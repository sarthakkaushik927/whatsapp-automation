// Turns a WhatsApp sender id into a phone number.
// Ids look like "919876543210@c.us" (phone) or "123456789@lid" (hidden id that must be looked up).
const { digits } = require('../services/settingsService');

class SenderResolver {
  constructor() {
    this.cache = new Map(); // "123@lid" -> "919876543210"
  }

  async resolve(client, msg) {
    const id = msg.author || msg.from; // in groups, author is the real sender
    if (id.endsWith('@c.us')) return id.split('@')[0];
    if (this.cache.has(id)) return this.cache.get(id);

    let number = '';
    try {
      const [res] = await client.getContactLidAndPhone([id]);
      number = (res?.pn || '').split('@')[0];
    } catch {}
    if (!number) {
      try {
        number = (await msg.getContact())?.number || '';
      } catch {}
    }
    number = digits(number);
    if (number) this.cache.set(id, number);
    return number;
  }

  clear() {
    this.cache.clear();
  }
}

// Exact match, or a saved entry written without country code (e.g. 9876543210).
function findNumber(number, entries) {
  if (!number) return null;
  return entries.find((e) => number === e.number || (e.number.length >= 7 && number.endsWith(e.number))) || null;
}

module.exports = { SenderResolver, findNumber };
