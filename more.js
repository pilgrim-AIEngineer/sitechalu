import { scan } from './scan.js';
// What can be told from the home page's own code, without opening a browser. Small on purpose: only faults that are sure enough to say to a stranger.
const digits = (s) => decodeURIComponent(String(s)).replace(/\D/g, '');
// Only words that are wrong in every kind of English. Names and Indian words are never touched.
const WRONG = Object.fromEntries('accomodation:accommodation accomodate:accommodate acheive:achieve acheivement:achievement accross:across adress:address advertisment:advertisement agressive:aggressive alot:a_lot amature:amateur apparantly:apparently appartment:apartment appoinment:appointment appointmnet:appointment apointment:appointment assesment:assessment availble:available avaliable:available availabe:available awarness:awareness basicly:basically beautifull:beautiful becuase:because begining:beginning beleive:believe benifit:benefit benifits:benefits buisness:business bussiness:business busines:business catagory:category catagories:categories certifcate:certificate cheif:chief collegue:colleague comming:coming commited:committed commitee:committee comittment:commitment committment:commitment comparision:comparison compatable:compatible completly:completely concious:conscious conveniant:convenient convinient:convenient custmer:customer custumer:customer definately:definitely delievery:delivery delivary:delivery dependant_on:dependent_on desgin:design developement:development diffrent:different disapoint:disappoint efficent:efficient eligable:eligible embarass:embarrass enviroment:environment environement:environment equiped:equipped equipement:equipment excelent:excellent excellant:excellent existance:existence experiance:experience expereince:experience experince:experience facilites:facilities facilties:facilities familar:familiar finaly:finally foriegn:foreign freind:friend garantee:guarantee gaurantee:guarantee guarentee:guarantee goverment:government happend:happened hygeine:hygiene hygenic:hygienic hygeinic:hygienic immediatly:immediately imediately:immediately independant:independent infomation:information informations:information infrastucture:infrastructure intrest:interest intrested:interested interupt:interrupt knowlege:knowledge knowledgable:knowledgeable lenght:length liason:liaison libary:library maintainance:maintenance maintenence:maintenance managment:management medcine:medicine neccessary:necessary necesary:necessary noticable:noticeable occassion:occasion occured:occurred occurence:occurrence occuring:occurring oppurtunity:opportunity opportunites:opportunities orignal:original paitent:patient paitents:patients parrallel:parallel payed_for:paid_for perfomance:performance performence:performance permanant:permanent persue:pursue posible:possible prefered:preferred preperation:preparation priviledge:privilege proffesional:professional profesional:professional professonal:professional proffessional:professional promiss:promise publically:publicly qualilty:quality qaulity:quality quailty:quality questionaire:questionnaire realy:really recieve:receive recieved:received recomend:recommend reccomend:recommend recommanded:recommended refered:referred relevent:relevant reliabe:reliable religous:religious reponsible:responsible resturant:restaurant restaraunt:restaurant restuarant:restaurant responsability:responsibility satisfactoin:satisfaction satisfation:satisfaction seperate:separate seperately:separately sucess:success succesful:successful successfull:successful sucessful:successful suprise:surprise surprize:surprise technolgy:technology temprature:temperature tommorow:tomorrow tommorrow:tomorrow tounge:tongue transfered:transferred truely:truly unfortunatly:unfortunately untill:until usefull:useful vaccum:vacuum vegeterian:vegetarian wich:which wellcome:welcome writting:writing'.split(' ').map((x) => x.split(':').map((y) => y.replaceAll('_', ' '))).filter(([a, b]) => a !== b));
const WORD = new RegExp(`\\b(${Object.keys(WRONG).join('|')})\\b`, 'gi'), TWICE = /(?<![-\w])(the|and|of|to|is|in|for|with|our|we|your|are) \1(?![-\w])/gi;
export function misspellings(text) {
  const out = new Map(); for (const m of text.matchAll(WORD)) if (m[0] !== m[0].toUpperCase() || m[0].length > 5) out.set(m[0].toLowerCase(), WRONG[m[0].toLowerCase()]); for (const m of text.matchAll(TWICE)) if (!/^in$/i.test(m[1]) || !/\b(sign|log|check|opt|fill|plug|zoom|come|move|settle|step|walk|drop|stay|bring|get|join|turn)(s|ed|ing|ged|ging)?\s$/i.test(text.slice(Math.max(0, m.index - 14), m.index))) out.set(m[0].toLowerCase(), m[1].toLowerCase()); return [...out].map(([wrong, right]) => ({ wrong, right }));
}
// "informations" is a mistake in English and right in French. The page's own label is not enough: many building tools
// write "en" on everything, so the small words decide as well.
const SMALL = /^(the|and|of|to|is|are|for|with|your|you|our|we|this|from)$/;
export function english(html, text) {
  const lang = html.slice(0, 5000).match(/<html\b[^>]{0,300}?\blang\s*=\s*["']?([a-z]{2})/i)?.[1]; if (lang && !/^en$/i.test(lang)) return false;
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? []; return words.length < 20 || words.filter((w) => SMALL.test(w)).length / words.length > 0.05;
}
// Our rules for phone numbers are the Indian ones. They must not judge a number in Boston or Berlin.
export const INDIA = /₹|\bINR\b|\bindian?\b|\+91\b|\bRs\.? ?\d|\b(uttar pradesh|madhya pradesh|andhra pradesh|himachal|uttarakhand|jharkhand|chhattisgarh|maharashtra|karnataka|tamil nadu|kerala|gujarat|rajasthan|punjab|haryana|bihar|west bengal|telangana|odisha|assam|goa|delhi|mumbai|bengaluru|bangalore|kolkata|chennai|hyderabad|pune|ahmedabad|varanasi|kashi|jaipur|lucknow|noida|gurugram|gurgaon|indore|bhopal|patna|surat)\b/i;
const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
// The year beside the © sign, as a visitor reads it. "Since 1998", a law or a standard is not that year, and "2019 to present" never gets old.
const SIGN = /(?:©|\bcopyright\b|\(c\)(?=\s*(?:copyright\s*)?\d{4}))(?:(?!\b(?:est|since|established|founded|incorporated|started|act|iso)\b)[^\n]){0,40}?\b((?:19|20)\d\d)\b(?:\s*(?:[-–—]|to|until)\s*((?:19|20)\d\d\b|\d\d\b|present|now|today|current))?|\b((?:19|20)\d\d)\s*(?:©|\bcopyright\b)/gi;
export function signYear(text) {
  let best = 0; for (const [, from, to, before] of text.matchAll(SIGN)) { if (/^\D/.test(to ?? '')) return null; best = Math.max(best, +(to ? to.length === 2 ? from.slice(0, 2) + to : to : from ?? before)); }
  return best || null;
}
// Two years behind looks forgotten. Last year's number gets a word too, but only while the new year is young.
export function late(text, today = new Date()) { const y = signYear(text), now = today.getFullYear(); return y && (y < now - 1 || y === now - 1 && today.getMonth() < 2) ? y : null; }
export function oldYear(text, today = new Date()) { const y = late(text, today); return y && { level: 'tip', id: 'year', say: y < today.getFullYear() - 1 ? `The bottom of your page still says ${y}. People may wonder whether you are still in business.` : `The bottom of your page still says ${y}. A new year has begun: change it, or let it change by itself.` }; }
// A promise with a date that has passed. Only wording that clearly sets an end counts: a news item from last year is not a fault.
export function ended(text, today = new Date()) {
  const out = [], day = 864e5, re = new RegExp(`(?:valid (?:till|until|upto|up to|through)|(?:offer|sale|registrations?|admissions?|applications?|bookings?|discount)[^.\\n]{0,40}?(?:till|until|ends?(?: on)?|closes?(?: on)?|last date(?: is|:)?)|last date[^.\\n]{0,25}?|apply (?:by|before))\\s*:?\\s*(?:(\\d{1,2})(?:st|nd|rd|th)?[ ,-]+(${MONTHS})[a-z]*[ ,.-]+(20\\d\\d)|(${MONTHS})[a-z]*\\.? (\\d{1,2})(?:st|nd|rd|th)?,? (20\\d\\d)|(\\d{1,2})[/.-](\\d{1,2})[/.-](20\\d\\d))`, 'gi');
  for (const m of text.matchAll(re)) { const mon = (s) => MONTHS.split('|').indexOf(s.toLowerCase().slice(0, 3)); const d = m[1] ? new Date(+m[3], mon(m[2]), +m[1]) : m[4] ? new Date(+m[6], mon(m[4]), +m[5]) : +m[8] <= 12 ? new Date(+m[9], m[8] - 1, +m[7]) : null; if (d && today - d > 3 * day) out.push(m[0].replace(/\s+/g, ' ').trim()); }
  for (const m of text.matchAll(/admissions? (?:are )?(?:now )?open[^.\n]{0,20}?(20\d\d)(?:\s*[-–/]\s*(\d{2,4}))?/gi)) { const y = m[2] ? +String(m[2]).padStart(4, '20') : +m[1]; if (y < today.getFullYear()) out.push(m[0].replace(/\s+/g, ' ').trim()); }
  return [...new Set(out)];
}
export const STARTER = /^(vite( \+ .*| app)?|react app|create next app|next\.?js( app)?|lovable( app| generated project)?|bolt( app)?|v0 app|my (v0 )?(app|project|website)|untitled( (page|document|site))?|document|home ?page|svelte ?kit app|nuxt app|angular app|new site|welcome to .{0,20}starter.*)$|^web site created using create-react-app$|^(lovable generated project|generated by create next app|created with (v0|lovable|bolt).*)$/i;
// Names such as Acme or Jane Doe are left alone: on real websites they nearly always stand in an example that is meant to be there.
// Only a quote signed by John Doe, and contact details that belong to nobody, count as made up.
export const MADE_UP = /["”’★⭐]\s{0,3}[—–-]?\s{0,3}(john|jane) doe\b|\b123 (main|business|example) (street|st|road|rd|avenue|ave)\b|\b(hello|info|contact|support)@(example|yourcompany|yourdomain|company|domain|email)\.com\b|(?:©|\bcopyright|\bwelcome to|\babout)\s*(?:20\d\d)?\s*your (company|business) name\b|\+91[ -]?(98765[ -]?43210|12345[ -]?67890)|\[(your|insert)[^\]]{2,40}\]/i;
// Sample sentences that come with WordPress, Elementor, Wix, Shopify, Squarespace and Webflow, word for word. A "Lorem ipsum generator" is a tool, not a leftover.
export const FILLER = /lorem ipsum(?! (?:text )?(?:generator|maker|tool))(?! *&)|dolor sit amet|add your heading text here|click edit button to change this text|click here to add your own text|\bi.m a (?:paragraph|title)\. click here|just another wordpress site|welcome to wordpress\. this is your first post|this is an example page\. it.s different from a blog post|pair text with an image to focus on your chosen product|use this text to share information about your brand|give customers details about the banner image|it all begins with an idea\. maybe you want|your (?:title|content|tagline|address) goes here|what.s a rich text element\?|suspendisse varius enim/i;
// An Indian number reduced to its 10 digits, or a reason it cannot be dialled. Foreign numbers are left alone.
export function indian(raw) {
  const s = decodeURIComponent(String(raw)).replace(/^tel:/i, '').replace(/[;,].*$/, '').trim(); let d = digits(s);
  if (/^\+/.test(s) && !d.startsWith('91')) return { foreign: true };
  if (/^(1800|1860)\d{6,7}$/.test(d) || d.length <= 5 && d.length >= 3) return { ok: true, d };
  if (/^0091/.test(d)) d = d.slice(4); else if (/^\+91/.test(s)) d = d.slice(2); else if (d.length > 10 && d.startsWith('91')) d = d.slice(2); if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (/^(1800|1860)\d{6,7}$/.test(d)) return { ok: true, d };
  return { ok: d.length === 10, d };
}


const short = (s) => (s.length > 70 ? s.slice(0, 67) + '...' : s);

// What a shared link shows. WhatsApp and the like never run a page's scripts, so this has to read the page as it was sent.
// named: the page's own title is already reported, so only the lines meant for shared links count here.
export function shared(sent, { cut = false, named = false } = {}) {
  const { title, meta } = scan(sent), own = [meta('og:title'), meta('og:description')], words = (named ? own : [own[0] || title, own[1] || meta('description')]).find((x) => STARTER.test(x ?? '')), picture = TOOL_PICTURE.test(meta('og:image') ?? '');
  if (words || picture) return [{ level: 'warn', id: 'preview', say: `When your link is shared, WhatsApp shows the building tool's ${[picture && 'picture', words && 'words'].filter(Boolean).join(' and ')}, not yours${words ? `: "${short(words)}"` : ''}.` }];
  return meta('og:image') || cut ? [] : [{ level: 'tip', id: 'preview', say: 'Set a photo for when your link is shared on WhatsApp.' }];
}

// warn: worth fixing soon. tip: the page works, but this would make it do more.
// cut: only the first part of a long page was read, so nothing may be called missing from it.
export function more(html, { today = new Date(), cut = false, host = '' } = {}) {
  const { title, links, details, lines: text, meta } = scan(html), f = [], india = /\.(in|bharat)$/i.test(host) || INDIA.test(text) || links.some((h) => /^tel:(\+|00)91|wa\.me\/\+?91[6-9]\d{9}/i.test(h)), add = (level, id, say) => f.push({ level, id, say }), desc = meta('description');
  if (/noindex/i.test(meta('robots') ?? '')) add('bad', 'noindex', 'Your page tells Google not to show it. People searching for you will not find it.');
  if (!title) { if (!cut) add('warn', 'title', 'Your page has no name, so Google has to make one up.'); } else if (STARTER.test(title) || STARTER.test(desc ?? '')) add('warn', 'title', `Google shows the building tool's words, not yours: "${short(STARTER.test(title) ? title : desc)}".`);
  const tel = links.filter((h) => /^tel:/i.test(h)).map((h) => ({ h, n: safeIndian(h) })).find((x) => x.n && !x.n.foreign && !x.n.ok && (india || x.n.d.length === 0 || x.n.d.length > 15));
  if (tel) add('bad', 'call', `A call button holds a number that cannot be dialled: ${short(tel.h.slice(4))}.`);
  const chat = links.map((h) => h.match(/^(?:https?:)?\/\/(?:www\.)?wa\.me\/\+?(\d+)\/?(?:\?|$)/i) ?? h.match(/^(?:https?:)?\/\/api\.whatsapp\.com\/send\/?\?(?:[^#]*&)?phone=(?:\+|%2B)?(\d+)/i)).filter(Boolean).map((m) => m[1]).find((n) => noCountry(n, india));
  if (chat) add('bad', 'whatsapp', `Your WhatsApp button has no country code (${chat}), so the chat does not open. Put ${india ? '91' : 'your country code'} in front.`);
  const sample = !tel && !chat && links.map(sampleNumber).find(Boolean);
  if (sample) add('warn', 'sample', `A call or WhatsApp button seems to hold a sample number (${sample}). Is it yours?`);
  const filler = text.match(FILLER); if (filler) add('warn', 'filler', `Sample text that came with the building tool is still on the page: "${short(filler[0])}".`); const fake = text.match(MADE_UP); if (fake) add('warn', 'made-up', `Made-up details are still on the page: "${short(fake[0].trim())}".`);
  const old = ended(text, today)[0]; if (old) add('warn', 'ended', `The page still mentions something that has ended: "${short(old)}".`);
  const typo = english(html, text) && misspellings(text).find((t) => !host.includes(t.wrong)); if (typo) add('warn', 'spelling', `Spelling: "${typo.wrong}" should be "${typo.right}".`);
  if (!desc && !cut) add('tip', 'description', 'Give Google a one-line description of your business. It has to pick random words now.');
  if (!details && !cut && (india || links.some((h) => /^tel:|wa\.me\//i.test(h)) || /\b(opening hours|open (daily|today|mon)|visit us|directions)\b/i.test(text))) add('tip', 'details', 'Give Google your name, address, phone and hours in its own format.');
  return f;
}
// A WhatsApp number without its country code. A complete number from Singapore or New Zealand also has ten digits, so outside India such a number is left alone.
export const noCountry = (n, india) => n.length < 8 || n.length === 10 && /^[6-9]/.test(n) && (india || !/^(6[4-9]|960)/.test(n));
// The share picture that Lovable and Bolt put into every new project.
const TOOL_PICTURE = /^https?:\/\/(www\.)?(lovable\.dev\/opengraph-image|bolt\.new\/static\/og)/i;
// 9876543210, (555) 123-4567 and the like: numbers that stand in templates until somebody puts in the real one.
export const sampleNumber = (h) => { const d = h.match(/^(?:tel:|(?:https?:)?\/\/(?:www\.)?wa\.me\/)([^?#;,/]{10,40})/i)?.[1].replace(/%[0-9a-f]{2}/gi, '').replace(/\D/g, '').replace(/^(?:00)?(?:91|1)(?=\d{10}$)/, ''); return /^(9876543210|1234567890|0123456789|5551234567|(\d)\2{9})$/.test(d ?? '') ? d : null; };
function safeIndian(h) { try { return indian(h); } catch { return null; } }
