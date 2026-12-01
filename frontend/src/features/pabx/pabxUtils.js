export const EMERGENCY_QUICK_ACCESS = [
  {
    id: 'emergency-medical',
    title: 'Medical Center',
    subtitle: 'Campus Medical Officer & First Aid',
    extension: '1210',
    altExtension: '6220 / 6810',
    badge: 'Medical Emergency',
    tone: 'medical',
  },
  {
    id: 'emergency-security',
    title: 'Security Control',
    subtitle: 'NSU Central Security Office (24/7)',
    extension: '1231',
    altExtension: 'Gates: 6840 · 6850',
    badge: '24/7 Security',
    tone: 'security',
  },
  {
    id: 'emergency-it',
    title: 'IT Helpdesk',
    subtitle: 'Campus IT Support (8 AM – 10 PM)',
    extension: '1400',
    altExtension: 'Student Desk: 1407',
    badge: 'IT Support',
    tone: 'it',
  },
];

export const CATEGORY_ORDER = [
  'Academic',
  'Administrative',
  'Student Services',
  'IT & Technical Services',
  'Research & Centers',
];

export const CATEGORY_TONE_MAP = {
  Academic: 'academic',
  Administrative: 'admin',
  'Student Services': 'student',
  'IT & Technical Services': 'it',
  'Research & Centers': 'research',
};

export const SMART_INTENT_CHIPS = [
  { id: 'all', label: 'All Directory' },
  { id: 'favorites', label: 'Saved Speed Dial' },
  { id: 'leadership', label: 'Deans & Chairs' },
  { id: 'desks', label: 'Helpdesks & Offices' },
  { id: 'has-ext', label: 'With Ext. Only' },
];

/** Extract dialable extension list (supports "1121/1120" -> ["1121", "1120"]). */
export function parseExtensions(extensionText) {
  if (!extensionText) return [];
  return String(extensionText)
    .split('/')
    .map((part) => part.replace(/[^\d+*#]/g, '').trim())
    .filter(Boolean);
}

/** Detect if a contact represents a room, lab, helpdesk, or office rather than an individual. */
export function isServiceDesk(contact) {
  const hay = `${contact.name} ${contact.designation || ''}`.toLowerCase();
  return (
    /(desk|helpline|hotline|office|room|lab|center|hall|library|workshop|pharmacy|store|gate|parking|court|clinic|cwc|cacs|kgf|moot|support team|dispatch|bookshop|pabx|operator|section|zone|control|gym|pump|plant|hvac|stp)/i.test(
      hay
    ) && !/^(dr\.|prof\.|professor|mr\.|ms\.|mrs\.|md\.|engr\.|squadron|wing|brig|lt col|amb\.)/i.test(contact.name.trim())
  );
}

/** Detect leadership / priority roles for subtle visual badges. */
export function getRoleTier(contact) {
  const role = `${contact.designation || ''} ${contact.name || ''}`.toLowerCase();
  if (/(vice-chancellor|pro vice-chancellor|treasurer|chairman|registrar|proctor\b|controller of examinations|dean\b|chair\b|chairman\b|head of)/i.test(role)) {
    return 'Leadership';
  }
  if (/(helpdesk|helpline|hotline|front desk|information desk)/i.test(role)) {
    return 'Helpdesk';
  }
  return '';
}

/** Generate clean 2-letter initials for a person contact. */
export function getInitials(name = '') {
  const cleaned = name
    .replace(/\b(Dr\.|Prof\.|Professor|Mr\.|Ms\.|Mrs\.|Md\.|Engr\.|Mst\.|Kh\.|Brig Gen \(Rtd\)|Wing Commander \(Retd\.\)|Squadron Leader|Lt Col|Amb\.|Barrister)\b/gi, '')
    .replace(/[^A-Za-z\s]/g, ' ')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/** Smart multi-token search: every word in query must match across any field of the contact. */
export function matchesSmartSearch(contact, query) {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const haystack = [
    contact.name,
    contact.designation,
    contact.extension_number,
    contact.department_name,
    contact.department_category,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return tokens.every((token) => haystack.includes(token));
}

export function matchesIntentChip(contact, intentId, favoriteIds) {
  switch (intentId) {
    case 'favorites':
      return favoriteIds.has(contact.id);
    case 'leadership':
      return getRoleTier(contact) === 'Leadership';
    case 'desks':
      return getRoleTier(contact) === 'Helpdesk' || isServiceDesk(contact);
    case 'has-ext':
      return Boolean((contact.extension_number || '').trim());
    default:
      return true;
  }
}

export async function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.opacity = '0';
  document.body.appendChild(helper);
  helper.select();
  document.execCommand('copy');
  document.body.removeChild(helper);
}
