// In-memory activity feed + counters shown on the dashboard.
class ActivityLog {
  constructor(limit = 200) {
    this.limit = limit;
    this.items = [];
    this.stats = { replies: 0, skipped: 0, errors: 0 };
  }

  add(type, data = {}) {
    this.items.unshift({ t: Date.now(), type, ...data });
    if (this.items.length > this.limit) this.items.pop();
    if (type === 'reply') this.stats.replies++;
    if (type === 'skip') this.stats.skipped++;
    if (type === 'error') this.stats.errors++;
    const who = data.name || data.from || '';
    console.log(`[${type}]${who ? ` ${who}:` : ''} ${data.text || ''}`.slice(0, 300));
  }

  recent(n = 100) {
    return this.items.slice(0, n);
  }
}

module.exports = { ActivityLog };
