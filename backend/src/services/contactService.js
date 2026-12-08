import { Company, deriveIntentTier } from '../models/Company.js';
import { Contact } from '../models/Contact.js';
import { AppError, ERROR_CODES } from '../utils/errors.js';
import { buildPaginationMeta, parsePaginationQuery } from '../utils/pagination.js';
import { getAccessibleActiveCompanyIds } from './companyService.js';

const CONTACT_SORT_FIELDS = ['firstName', 'lastName', 'email', 'createdAt', 'updatedAt'];

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toCompanyIntentDTO(company) {
  const breakdown = company.intentBreakdown || {};
  return {
    companyId: company._id.toString(),
    name: company.name,
    intentScore: company.intentScore,
    intentTier: deriveIntentTier(company.intentScore),
    intentBreakdown: {
      homepageVisit: breakdown.homepageVisit ?? 0,
      productPageVisit: breakdown.productPageVisit ?? 0,
      pricingPageVisit: breakdown.pricingPageVisit ?? 0,
      brochureDownload: breakdown.brochureDownload ?? 0,
      contactFormSubmission: breakdown.contactFormSubmission ?? 0,
      repeatVisit: breakdown.repeatVisit ?? 0,
    },
  };
}

export function toContactDTO(contact, companyDoc = null) {
  const dto = {
    id: contact._id.toString(),
    companyId: contact.companyId.toString(),
    firstName: contact.firstName,
    lastName: contact.lastName ?? null,
    email: contact.email ?? null,
    phone: contact.phone ?? null,
    jobTitle: contact.jobTitle ?? null,
    visitorId: contact.visitorId ?? null,
    createdAt: contact.createdAt.toISOString(),
    updatedAt: contact.updatedAt.toISOString(),
  };

  if (companyDoc) {
    dto.companyIntent = toCompanyIntentDTO(companyDoc);
  }

  return dto;
}

function assertReadRole(caller) {
  if (
    caller.role !== 'Admin' &&
    caller.role !== 'Sales Manager' &&
    caller.role !== 'Sales Representative' &&
    caller.role !== 'Marketing Manager'
  ) {
    throw new AppError(403, ERROR_CODES.FORBIDDEN, 'You do not have permission to view contacts.');
  }
}

function assertWriteRole(caller) {
  if (
    caller.role !== 'Admin' &&
    caller.role !== 'Sales Manager' &&
    caller.role !== 'Sales Representative'
  ) {
    throw new AppError(403, ERROR_CODES.FORBIDDEN, 'You do not have permission to modify contacts.');
  }
}

export async function listContacts(query, caller) {
  assertReadRole(caller);

  const { page, pageSize, skip, limit, sortBy, sortDirection, q } =
    parsePaginationQuery(query, {
      allowedSortFields: CONTACT_SORT_FIELDS,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });

  const accessibleCompanyIds = await getAccessibleActiveCompanyIds(caller, query.companyId);

  if (query.companyId && accessibleCompanyIds.length === 0) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Company not found.');
  }

  if (accessibleCompanyIds.length === 0) {
    return {
      items: [],
      pagination: buildPaginationMeta({ page, pageSize, totalItems: 0 }),
    };
  }

  const clauses = [{ companyId: { $in: accessibleCompanyIds } }];
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    clauses.push({
      $or: [
        { firstName: regex },
        { lastName: regex },
        { email: regex },
        { jobTitle: regex },
      ],
    });
  }

  const filter = clauses.length === 1 ? clauses[0] : { $and: clauses };

  const [contacts, totalItems] = await Promise.all([
    Contact.find(filter)
      .sort({ [sortBy]: sortDirection, _id: -1 })
      .skip(skip)
      .limit(limit),
    Contact.countDocuments(filter),
  ]);

  if (caller.role === 'Marketing Manager' && contacts.length > 0) {
    const uniqueCompanyIds = Array.from(
      new Set(contacts.map((contact) => contact.companyId.toString()))
    );
    const companies = await Company.find({
      _id: { $in: uniqueCompanyIds },
      archivedAt: null,
    })
      .select('name intentScore intentBreakdown')
      .lean();
    const companyMap = new Map(
      companies.map((company) => [company._id.toString(), company])
    );

    return {
      items: contacts.map((contact) =>
        toContactDTO(contact, companyMap.get(contact.companyId.toString()) ?? null)
      ),
      pagination: buildPaginationMeta({ page, pageSize, totalItems }),
    };
  }

  return {
    items: contacts.map((contact) => toContactDTO(contact)),
    pagination: buildPaginationMeta({ page, pageSize, totalItems }),
  };
}

export async function createContact(body, caller) {
  assertWriteRole(caller);

  const accessibleCompanyIds = await getAccessibleActiveCompanyIds(caller, body.companyId);
  if (accessibleCompanyIds.length === 0) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Company not found.');
  }

  const created = await Contact.create({
    companyId: accessibleCompanyIds[0],
    firstName: body.firstName,
    lastName: body.lastName ?? null,
    email: body.email ?? null,
    phone: body.phone ?? null,
    jobTitle: body.jobTitle ?? null,
  });

  return toContactDTO(created);
}

export async function getContactById(contactId, caller) {
  assertReadRole(caller);

  const accessibleCompanyIds = await getAccessibleActiveCompanyIds(caller);
  if (accessibleCompanyIds.length === 0) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Contact not found.');
  }

  const contact = await Contact.findOne({
    _id: contactId,
    companyId: { $in: accessibleCompanyIds },
  });
  if (!contact) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Contact not found.');
  }

  if (caller.role === 'Marketing Manager') {
    const company = await Company.findOne({
      _id: contact.companyId,
      archivedAt: null,
    })
      .select('name intentScore intentBreakdown')
      .lean();
    if (!company) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Contact not found.');
    }
    return toContactDTO(contact, company);
  }

  return toContactDTO(contact);
}

export async function updateContact(contactId, body, caller) {
  assertWriteRole(caller);

  const accessibleCompanyIds = await getAccessibleActiveCompanyIds(caller);
  if (accessibleCompanyIds.length === 0) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Contact not found.');
  }

  const updateFields = {};
  if ('firstName' in body) updateFields.firstName = body.firstName;
  if ('lastName' in body) updateFields.lastName = body.lastName;
  if ('email' in body) updateFields.email = body.email;
  if ('phone' in body) updateFields.phone = body.phone;
  if ('jobTitle' in body) updateFields.jobTitle = body.jobTitle;

  const updated = await Contact.findOneAndUpdate(
    { _id: contactId, companyId: { $in: accessibleCompanyIds } },
    { $set: updateFields },
    { new: true, runValidators: true }
  );

  if (!updated) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Contact not found.');
  }

  return toContactDTO(updated);
}
