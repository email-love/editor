/**
 * A personalization tag in each ESP connector's own language (the platforms Builder sends to through
 * its copy of the Email Love plugin's senders, backend/services/espConnectors, and Dotdigital, which
 * the plugin and Builder export as HTML to paste in). The plugin has no such
 * table: people type each platform's tags straight into Figma. So these are Builder's defaults, from
 * each platform's documented personalization syntax, made from the tag's label ("First name"):
 *
 *   klaviyo         Django template language   {{ first_name }}               |default:'x'
 *   mailchimp       merge tags                 *|FNAME|*                      *|IF:…|* … *|ELSE:|* … *|END:IF|*
 *   hubspot         HubL                       {{ contact.firstname }}        {{ personalization_token('contact.firstname', 'x') }}:
 *                                                                              filters don't apply to contact tokens in email
 *   sendgrid        Handlebars                 {{first_name}}                 {{#if}} … {{else}} … {{/if}}
 *   brevo           Brevo template language    {{ contact.FIRSTNAME }}        | default : "x"
 *   activecampaign  personalization tags       %FIRSTNAME%                    (no fallback form: the tag only)
 *   moengage        Jinja                      {{UserAttribute['First Name']}} |default('x', true); '' when none, since
 *                                                                              MoEngage drops a send whose tag is empty.
 *                                                                              Its standard fields by their reserved names
 *   mailjet         contact properties         [[data:firstname:"x"]]
 *   postmark        Mustachio                  {{first_name}}                 {{#first_name}}…{{/first_name}}{{^first_name}}x{{/first_name}}
 *   pardot          variable tags (PML)        %%first_name%%                 (defaults are set on the prospect field) — PML, as
 *                                                                              the plugin's %%unsubscribe%% is: an email can't mix it with HML
 *   dotdigital      contact data fields        @FIRSTNAME@                    (defaults are set on the data field)
 *   airship         Handlebars                 {{first_name}}                 {{$def first_name "x"}}
 *   sailthru        Zephyr                     {profile.vars.first_name}      {if …}…{else}x{/if}
 *   emarsys         ESL                        {{ Contact.1 }}                |default('x'). Fields are numbered: Builder knows
 *                                                                              first name (1), last name (2) and email (3); any
 *                                                                              other tag keeps its label until its number is entered
 *   mailerlite      variables                  {$name}                        (no fallback form: the tag only)
 *   mailerliteclassic  (the same)
 *   blueshift       Liquid                     {{ user.firstname }}           | default: 'x'
 *   netcore         attributes                 [%FIRST_NAME%]                 (no fallback form: the tag only)
 *   sendx           Go templates               {{.FirstName}}                 {{fallback .FirstName "x"}}
 *   onesignal       Liquid                     {{ first_name }}               | default: 'x'
 *   acoustic        personalization fields     %%First name%%                 (defaults are set on the database field). Acoustic
 *                                                                              matches the database's column name, so the label is kept as it is
 *   zeta            ZML                        {{ first_name }}               | default: 'x'. Profile properties bare, as Zeta's
 *                                                                              ZML reference writes them
 *   insider         dynamic content            {{name}}                       {{name|x}}. The basic email syntax, without
 *                                                                              requiring the campaign's Liquid Tags option
 *   marketo         tokens                     {{lead.First Name}}            :default=x. Lead fields by their Marketo names (First Name,
 *                                                                              Email Address; company fields are company.*); any other
 *                                                                              tag is lead.<Label In Title Case> until its token is entered
 *
 * A tag can sit in an href or alt, where a straight double quote ends the attribute (and MJML cuts the link
 * there). So a fallback written as a string is single-quoted where the platform takes single quotes, with the
 * fallback's own quotes curled. Brevo, Mailjet, Airship and SendX are written double-quoted, as Builder knows
 * no other quoting for them; there only a double quote in the fallback is curled.
 *
 * A workspace owner can replace any of them per tag (personalization_tags.esp_syntax, migration 095);
 * then that text is used as it is, and the fallback is theirs to write.
 */

export const TAG_PLATFORMS = {
  klaviyo: { label: 'Klaviyo', language: 'Django', example: "{{ first_name|default:'there' }}" },
  mailchimp: { label: 'Mailchimp', language: 'Merge tags', example: '*|FNAME|*' },
  hubspot: { label: 'HubSpot', language: 'HubL', example: '{{ contact.firstname }}' },
  sendgrid: { label: 'SendGrid', language: 'Handlebars', example: '{{first_name}}' },
  brevo: { label: 'Brevo', language: 'Brevo template language', example: '{{ contact.FIRSTNAME }}' },
  activecampaign: { label: 'ActiveCampaign', language: 'Personalization tags', example: '%FIRSTNAME%' },
  moengage: { label: 'MoEngage', language: 'Jinja', example: "{{UserAttribute['First Name']|default('', true)}}" },
  mailjet: { label: 'Mailjet', language: 'Contact properties', example: '[[data:firstname:""]]' },
  postmark: { label: 'Postmark', language: 'Mustachio', example: '{{first_name}}' },
  pardot: { label: 'Pardot', language: 'Variable tags', example: '%%first_name%%' },
  dotdigital: { label: 'Dotdigital', language: 'Contact data fields', example: '@FIRSTNAME@' },
  airship: { label: 'Airship', language: 'Handlebars', example: '{{first_name}}' },
  sailthru: { label: 'Sailthru', language: 'Zephyr', example: '{profile.vars.first_name}' },
  emarsys: { label: 'Emarsys', language: 'ESL', example: '{{ Contact.1 }}' },
  mailerlite: { label: 'MailerLite', language: 'Variables', example: '{$name}' },
  mailerliteclassic: { label: 'MailerLite Classic', language: 'Variables', example: '{$name}' },
  blueshift: { label: 'Blueshift', language: 'Liquid', example: '{{ user.firstname }}' },
  netcore: { label: 'Netcore', language: 'Attributes', example: '[%FIRST_NAME%]' },
  sendx: { label: 'SendX', language: 'Merge tags', example: '{{.FirstName}}' },
  onesignal: { label: 'OneSignal', language: 'Liquid', example: '{{ first_name }}' },
  acoustic: { label: 'Acoustic', language: 'Personalization fields', example: '%%First Name%%' },
  zeta: { label: 'Zeta', language: 'ZML', example: "{{ first_name | default: 'there' }}" },
  insider: { label: 'Insider One', language: 'Dynamic content', example: '{{name|there}}' },
  marketo: { label: 'Marketo', language: 'Tokens', example: '{{lead.First Name:default=there}}' },
}
export const TAG_PLATFORM_IDS = Object.keys(TAG_PLATFORMS)

const OWN_SYNTAX_COLUMNS = { braze: 'braze_syntax', iterable: 'iterable_syntax', customerio: 'customerio_syntax', sfmc: 'sfmc_syntax' }
const filled = value => !!String(value ?? '').trim()

/** Every platform a tag can belong to (migration 140), with its name. */
export const TAG_SOURCES = { braze: 'Braze', iterable: 'Iterable', customerio: 'Customer.io', sfmc: 'Salesforce Marketing Cloud', beehiiv: 'Beehiiv', ...Object.fromEntries(TAG_PLATFORM_IDS.map(id => [id, TAG_PLATFORMS[id].label])) }
export const TAG_SOURCE_ALL = 'all'
export const tagSourceName = id => id === TAG_SOURCE_ALL ? 'All platforms' : TAG_SOURCES[id] || id

const ACCOUNT_ID = /^(w|a)[1-9]\d{0,15}$/
/** Whether this is an account's id, as services/espAccounts.js names them. */
export const isAccountId = value => typeof value === 'string' && ACCOUNT_ID.test(value)

/** A platform someone chose for a tag, checked. { value } or { error }. */
export function cleanTagSource(value) {
  return value === TAG_SOURCE_ALL || (typeof value === 'string' && Object.hasOwn(TAG_SOURCES, value)) ? { value } : { error: 'Choose a platform for this tag.' }
}

/** The account someone chose for a tag on a platform, checked: none means all of that platform's. { value } or { error }. */
export function cleanTagAccount(value, source) {
  if (value === undefined || value === null || value === '' || source === TAG_SOURCE_ALL) return { value: null }
  return isAccountId(value) ? { value } : { error: 'Choose an account for this tag.' }
}

/** The platforms a tag has its own syntax for. */
export function tagPlatforms(tag) {
  const columns = Object.entries(OWN_SYNTAX_COLUMNS).filter(([, column]) => filled(tag?.[column])).map(([id]) => id)
  const others = tag?.esp_syntax && typeof tag.esp_syntax === 'object' ? Object.entries(tag.esp_syntax).filter(([, syntax]) => filled(syntax)).map(([id]) => id) : []
  return [...new Set([...columns, ...others])]
}

/**
 * The platform a tag belongs to: what's recorded (source_esp), or for a tag with nothing recorded, what it holds. An
 * import leaves a tag with a platform's syntax and no example or fallback, so that's that platform's. A tag with no
 * syntax of its own, or with an example or fallback (the seeded First name, anything someone has filled in), is for all.
 */
export function tagSource(tag) {
  if (filled(tag?.source_esp)) return tag.source_esp
  const own = tagPlatforms(tag)
  return own.length && !filled(tag?.example_value) && !filled(tag?.fallback_value) ? own[0] : TAG_SOURCE_ALL
}

/**
 * Whether to offer a tag for where an email is going. With no platform: every tag. A tag from one account shows for that
 * account, and with no account chosen yet, for the platform. Otherwise it belongs to that platform or to all of them, or
 * someone wrote it code for that platform. Only what's offered: nothing is deleted, and exports read every tag.
 */
export function tagFitsPlatform(tag, esp, account = null) {
  if (!esp || esp === 'html') return true
  const source = tagSource(tag)
  if (source === esp && filled(tag?.source_account)) return !account || tag.source_account === account
  if (tagPlatforms(tag).includes(esp)) return true
  return source === TAG_SOURCE_ALL || source === esp
}

/** A tag's place, to show: "All platforms", "Iterable", "Iterable · Client X". accounts: [{ id, name }], or null when they aren't known. */
export function tagSourceLabel(tag, accounts = null) {
  const source = tagSource(tag)
  const name = tagSourceName(source)
  if (source === TAG_SOURCE_ALL || !filled(tag?.source_account) || !accounts) return name
  const account = accounts.find(item => item.id === tag.source_account)
  return `${name} · ${account ? account.name || 'First account' : 'account removed'}`
}
export const TAG_SYNTAX_MAX = 500

// The platforms' own names for the common contact fields, where they aren't the label made into a key.
const MAILCHIMP = { first_name: 'FNAME', last_name: 'LNAME', email: 'EMAIL', email_address: 'EMAIL', phone: 'PHONE', phone_number: 'PHONE', address: 'ADDRESS', birthday: 'BIRTHDAY' }
const HUBSPOT = { first_name: 'firstname', last_name: 'lastname', email_address: 'email', phone_number: 'phone', company_name: 'company', job_title: 'jobtitle' }
const MAILERLITE = { first_name: 'name', email_address: 'email', phone_number: 'phone', company_name: 'company' }
const BLUESHIFT = { first_name: 'firstname', last_name: 'lastname', email_address: 'email' }
// Insider's default attributes and email fallback syntax:
// academy.insiderone.com/v1/docs/default-attributes and /docs/personalize-emails-with-dynamic-content.
const INSIDER = { first_name: 'name', last_name: 'surname', email_address: 'email', phone: 'phone_number', date_of_birth: 'birthday' }
const EMARSYS = { first_name: 1, last_name: 2, email: 3, email_address: 3 }
// MoEngage's own standard attributes, by the readable names it reserves for them (moengage-jinja/references/
// data-sources.md:32-38). A name is matched exactly, so "First name" isn't its First Name.
const MOENGAGE = {
  first_name: 'First Name', last_name: 'Last Name', name: 'Name', full_name: 'Name', email: 'Email', email_address: 'Email',
  phone: 'Mobile Number', phone_number: 'Mobile Number', mobile: 'Mobile Number', mobile_number: 'Mobile Number',
  birthday: 'Birthday', date_of_birth: 'Birthday', gender: 'Gender', location: 'Location',
}
// Klaviyo fills only these bare names from the profile; its other standard fields are person.<field>, and any
// other property is person|lookup:'<its name>', as Klaviyo's Personalization menu writes it. A bare {{ plan }}
// renders blank in a send, so the fallback would always show.
const KLAVIYO_BARE = new Set(['first_name', 'last_name', 'full_name', 'email'])
const KLAVIYO = {
  email_address: 'email', name: 'full_name', company: 'person.organization', company_name: 'person.organization', organization: 'person.organization',
  title: 'person.title', job_title: 'person.title', phone: 'person.phone_number', phone_number: 'person.phone_number',
  city: 'person.City', region: 'person.Region', state: 'person.Region', country: 'person.Country', zip: 'person.Zipcode', zipcode: 'person.Zipcode', postal_code: 'person.Zipcode',
}
// Marketo's own field names for its standard person and company fields (its tokens use the field's display name).
const MARKETO = {
  first_name: 'lead.First Name', last_name: 'lead.Last Name', email: 'lead.Email Address', email_address: 'lead.Email Address',
  job_title: 'lead.Job Title', title: 'lead.Job Title', phone: 'lead.Phone Number', phone_number: 'lead.Phone Number',
  city: 'lead.City', state: 'lead.State', country: 'lead.Country', postal_code: 'lead.Postal Code', zip: 'lead.Postal Code',
  company: 'company.Company Name', company_name: 'company.Company Name',
}
const titleWords = label => String(label || '').replace(/[{}:=]/g, ' ').trim().split(/\s+/).filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')

export const tagKey = label => String(label || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'tag'

// Braze's standard attributes are bare ${…}, with email_address and phone_number for email and phone; anything
// else is a custom attribute, which renders blank without its namespace (braze-liquid/references/data-sources.md:18-31,
// braze-liquid/SKILL.md:52-63).
const BRAZE_STANDARD = new Set(['first_name', 'last_name', 'email_address', 'phone_number', 'city', 'country', 'gender', 'language', 'date_of_birth', 'time_zone', 'user_id', 'braze_id'])
/** Braze's standard attribute names, read bare as ${name} (shared/edsDynamicBranding.mjs). */
export const BRAZE_STANDARD_NAMES = BRAZE_STANDARD
const BRAZE_NAMES = { email: 'email_address', phone: 'phone_number', birthday: 'date_of_birth', timezone: 'time_zone' }
export function brazeTag(label, slug) {
  const key = BRAZE_NAMES[tagKey(label)] || tagKey(label)
  return BRAZE_STANDARD.has(key) ? `{{\${${key}}}}` : `{{custom_attribute.\${${slug}}}}`
}
// Iterable's profile fields are case-sensitive camelCase: firstName, email, userId (iterable-handlebars/references/
// data-sources.md:30-36,85). Its reference names no others, so any other label is the label made into a key.
export const ITERABLE_FIELDS = { first_name: 'firstName', email: 'email', email_address: 'email', user_id: 'userId' }
const upper = key => key.replace(/_/g, '').toUpperCase()
const pascal = key => key.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('')
// A fallback can sit in an href or alt, where a straight double quote would end the attribute: it's curled.
export const attributeText = s => String(s).replace(/"([^"]*)"/g, '“$1”').replace(/"/g, '”')
// Each platform's own quoting: a fallback can't end the string it sits in.
const single = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")
// Liquid strings take single or double quotes and have no escape for either (shopify.github.io/liquid/basics/types).
// ZML and HubL take single quotes in a link (zeta-zml/references/figma-export.md:102, hubspot-hubl/references/
// figma-export.md:100), and Email Love's references document no escape for them. So: single quotes, which can't
// end an href, with the fallback's own quotes curled.
export const singleQuoted = s => `'${attributeText(s).replace(/'/g, '’')}'`
// A platform whose strings Builder knows only double-quoted: as before, with a double quote in the fallback curled.
const doubleQuoted = s => `"${attributeText(s).replace(/\\/g, '\\\\')}"`

/** The tag in `platform`'s language, or null when Builder has no default for that platform (or that field, on Emarsys). */
export function platformTagSyntax(platform, label, fallback = '') {
  const key = tagKey(label)
  const fb = String(fallback || '')
  switch (platform) {
    case 'klaviyo': {
      // A lookup that finds nothing prints "None" (Klaviyo's render API, 2026-10-30), so anything but a bare
      // name always has a default, empty when there's no fallback, as the Personalization menu writes it.
      if (KLAVIYO_BARE.has(key)) return fb ? `{{ ${key}|default:'${single(fb)}' }}` : `{{ ${key} }}`
      const field = KLAVIYO[key] || `person|lookup:'${single(String(label || '').trim())}'`
      return `{{ ${field}|default:'${single(fb)}' }}`
    }
    case 'mailchimp': {
      const tag = MAILCHIMP[key] || upper(key).slice(0, 10)
      return fb ? `*|IF:${tag}|**|${tag}|**|ELSE:|*${fb}*|END:IF|*` : `*|${tag}|*`
    }
    case 'hubspot': {
      // HubL filters don't apply to contact tokens in email, so |default prints nothing; personalization_token()
      // is the fallback that works there (hubspot-hubl/SKILL.md:12-25).
      const prop = HUBSPOT[key] || key.replace(/_/g, '')
      return fb ? `{{ personalization_token('contact.${prop}', ${singleQuoted(fb)}) }}` : `{{ contact.${prop} }}`
    }
    case 'sendgrid':
      return fb ? `{{#if ${key}}}{{${key}}}{{else}}${fb}{{/if}}` : `{{${key}}}`
    case 'brevo':
      return fb ? `{{ contact.${upper(key)} | default : ${doubleQuoted(fb)} }}` : `{{ contact.${upper(key)} }}`
    case 'activecampaign':
      return `%${upper(key)}%`
    case 'moengage': {
      // With true, the default also covers an empty value: in Jinja the one-argument form fires only when the
      // attribute is undefined (moengage-jinja/SKILL.md:86; MoEngage doesn't document which it ships).
      const name = MOENGAGE[key] || String(label || '').trim()
      return `{{UserAttribute['${single(name)}']|default('${single(attributeText(fb))}', true)}}`
    }
    case 'mailjet':
      return `[[data:${key.replace(/_/g, '')}:${doubleQuoted(fb)}]]`
    case 'postmark':
      return fb ? `{{#${key}}}{{${key}}}{{/${key}}}{{^${key}}}${fb}{{/${key}}}` : `{{${key}}}`
    case 'pardot':
      return `%%${key}%%`
    case 'dotdigital':
      return `@${upper(key)}@`
    case 'airship':
      return fb ? `{{$def ${key} ${doubleQuoted(fb)}}}` : `{{${key}}}`
    case 'sailthru':
      return fb ? `{if profile.vars.${key}}{profile.vars.${key}}{else}${fb}{/if}` : `{profile.vars.${key}}`
    case 'emarsys': {
      const field = EMARSYS[key]
      if (!field) return null
      return fb ? `{{ Contact.${field}|default('${single(fb)}') }}` : `{{ Contact.${field} }}`
    }
    case 'mailerlite':
    case 'mailerliteclassic':
      return `{$${MAILERLITE[key] || key}}`
    case 'blueshift': {
      const attr = BLUESHIFT[key] || key
      return fb ? `{{ user.${attr} | default: ${singleQuoted(fb)} }}` : `{{ user.${attr} }}`
    }
    case 'netcore':
      return `[%${key.toUpperCase()}%]`
    case 'sendx':
      return fb ? `{{fallback .${pascal(key)} ${doubleQuoted(fb)}}}` : `{{.${pascal(key)}}}`
    case 'onesignal':
      return fb ? `{{ ${key} | default: ${singleQuoted(fb)} }}` : `{{ ${key} }}`
    case 'acoustic': {
      // The column name as labelled; % would end the tag.
      const column = String(label || '').trim().replace(/%/g, '')
      return column ? `%%${column}%%` : null
    }
    case 'zeta':
      return fb ? `{{ ${key} | default: ${singleQuoted(fb)} }}` : `{{ ${key} }}`
    case 'insider': {
      const field = INSIDER[key] || key
      // Insider documents an unquoted fallback, with no escaping syntax. Keep it plain: braces or a pipe
      // would change the tag, angle brackets could introduce markup, and quotes must not end href/alt.
      // A workspace's saved esp_syntax takes precedence in tagSyntax and remains exactly as authored.
      const def = attributeText(fb).replace(/[{}|<>]/g, '').trim()
      return def ? `{{${field}|${def}}}` : `{{${field}}}`
    }
    case 'marketo': {
      // A default can't contain braces (they'd end the token).
      const token = MARKETO[key] || `lead.${titleWords(label) || 'Tag'}`
      const def = fb.replace(/[{}]/g, '').trim()
      return def ? `{{${token}:default=${def}}}` : `{{${token}}}`
    }
    default:
      return null
  }
}

/** A tag's saved per-platform syntax, kept to the known platforms and a sane length; {} when none. */
export function cleanTagSyntax(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out = {}
  for (const id of TAG_PLATFORM_IDS) {
    const text = typeof value[id] === 'string' ? value[id].trim() : ''
    if (text) out[id] = text.slice(0, TAG_SYNTAX_MAX)
  }
  return out
}
