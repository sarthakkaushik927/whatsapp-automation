// Decides whether to reply to an incoming message and sends the AI reply.
const { findNumber } = require('./senderResolver');

// Invisible marker at the start of bot replies in the self chat, so the bot never answers itself.
const BOT_MARK = '​';
const SELF_CONTEXT =
  'You are chatting with the owner himself in his own "Message yourself" chat. Talk to him directly as his personal assistant, not as him.';

class MessageHandler {
  constructor({ settings, ai, senders, whatsapp, log }) {
    this.settings = settings;
    this.ai = ai;
    this.senders = senders;
    this.whatsapp = whatsapp;
    this.log = log;
  }

  isProcessable(msg) {
    if (msg.fromMe || msg.isStatus || msg.from === 'status@broadcast') return false;
    return msg.type === 'chat' && Boolean(msg.body?.trim()); // text only
  }

  async isGroupTriggered(msg, s) {
    if (s.groupMode === 'off') return false;
    if (s.groupMode === 'selected' && !s.allowedGroups.some((g) => g.id === msg.from)) return false;
    if (s.groupTrigger === 'all') return true;

    const ids = (msg.mentionedIds || []).map((id) => (typeof id === 'string' ? id : id?._serialized));
    if (ids.some((id) => this.whatsapp.myIds.has(id))) return true;
    if (msg.hasQuotedMsg) {
      try {
        return Boolean((await msg.getQuotedMessage())?.fromMe);
      } catch {}
    }
    return false;
  }

  // Returns a reason string if a private chat should be skipped, else null.
  privateChatSkipReason(sender, s) {
    if (s.replyMode === 'allowlist') return findNumber(sender, s.allowedNumbers) ? null : 'Not in allowed numbers';
    return findNumber(sender, s.blockedNumbers) ? 'Blocked number' : null;
  }

  async describeContact(msg, sender, isGroup, s) {
    try {
      const contact = await msg.getContact();
      const saved = contact?.isMyContact ? contact.name : '';
      const profile = contact?.pushname || '';
      const label = findNumber(sender, s.allowedNumbers)?.label || '';
      const name = label || saved || profile || sender;

      if (isGroup) {
        const groupName = s.allowedGroups.find((g) => g.id === msg.from)?.name || (await msg.getChat())?.name || 'a group';
        return { name: `${name} @ ${groupName}`, speaker: name,
          context: `This is the WhatsApp group "${groupName}". The latest message is from "${name}". Reply as a group member would.` };
      }
      if (saved || label) {
        const who = label || saved;
        const extra = profile && profile !== who ? `, WhatsApp name "${profile}"` : '';
        return {
          name,
          speaker: name,
          context:
            `You are the owner, replying on WhatsApp to "${who}" (saved in contacts${extra}). ` +
            `The person messaging you is ${who}, NOT the owner — never call them the owner. Reply directly to their last message.`,
        };
      }
      return { name, speaker: name,
        context: `You are the owner, replying on WhatsApp to someone NOT saved in contacts${profile ? ` (WhatsApp name "${profile}")` : ''}. ` +
          'They are not the owner — never call them the owner. Treat them as someone barely known.' };
    } catch {
      return { name: sender, speaker: sender, context: '' };
    }
  }

  async handleSelf(msg, s) {
    if (msg.body?.startsWith(BOT_MARK)) return; // the bot's own reply
    const skip = (why) => this.log.add('skip', { from: 'me', name: 'Message yourself', text: why });
    if (!s.selfChat) return skip('Self chat replies are turned off (Contacts tab)');
    if (msg.type !== 'chat') return skip(`Not a text message (${msg.type})`);
    const text = msg.body?.trim();
    if (!text) return skip('Empty message');

    this.log.add('system', { text: `Self chat: got "${text.slice(0, 60)}", asking AI…` });
    const { text: reply, model } = await this.ai.reply('self', text, SELF_CONTEXT);
    if (!reply) return skip(`AI returned an empty reply (${model})`);
    await msg.reply(BOT_MARK + reply);
    this.log.add('reply', { from: 'me', name: 'Message yourself', text, reply, model });
  }

  async handle(client, msg, opts = {}) {
    try {
      const s = this.settings.get();
      if (!s.enabled) return;
      if (opts.self) return await this.handleSelf(msg, s);
      if (!this.isProcessable(msg)) return;

      const isGroup = msg.from.endsWith('@g.us');
      const sender = await this.senders.resolve(client, msg);

      if (isGroup) {
        if (!(await this.isGroupTriggered(msg, s))) return;
      } else {
        const reason = this.privateChatSkipReason(sender, s);
        if (reason) return this.log.add('skip', { from: sender || msg.from, text: reason });
      }

      let text = msg.body.trim();
      if (isGroup) text = text.replace(/@\d+/g, '').trim() || text;

      const who = await this.describeContact(msg, sender, isGroup, s);
      (await msg.getChat().catch(() => null))?.sendStateTyping().catch(() => {});

      const input = isGroup ? `${who.speaker}: ${text}` : text;
      const { text: reply, model } = await this.ai.reply(msg.from, input, who.context);
      if (!reply) return;

      await msg.reply(reply);
      this.log.add('reply', { from: sender, name: who.name, text, reply, model });
    } catch (err) {
      this.log.add('error', { text: `Message handling failed: ${err?.message || err}` });
    }
  }
}

module.exports = { MessageHandler };
