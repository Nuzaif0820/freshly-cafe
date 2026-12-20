class EventHub {
  constructor(db = null) {
    this.db = db;
    this.adminClients = new Set();
    this.customerClients = new Map();
    this.lastEventId = 0;
    this.pollTimer = null;
    this.pendingWrites = new Set();
  }

  async initCursor() {
    if (!this.db) return;
    const row = await this.db.get('SELECT COALESCE(MAX(id), 0) AS maxId FROM domain_events');
    this.lastEventId = Number(row?.maxId || 0);
  }

  startPolling(intervalMs = 1500) {
    if (!this.db || this.pollTimer) return;
    this.initCursor().catch(() => {});
    this.pollTimer = setInterval(async () => {
      try {
        const rows = await this.db.all(
          'SELECT * FROM domain_events WHERE id > ? ORDER BY id ASC LIMIT 100',
          this.lastEventId
        );
        for (const r of rows) {
          this.lastEventId = Number(r.id);
          const payload = JSON.parse(r.payload_json);
          if (r.target_role === 'admin') {
            this._writeToAdmins(r.event_name, payload);
          } else if (r.target_role === 'customer' && r.target_user_id) {
            this._writeToCustomer(Number(r.target_user_id), r.event_name, payload);
          } else if (r.target_role === 'all-customers') {
            this._writeToAllCustomers(r.event_name, payload);
          }
        }
      } catch {
        // Ignore transient read contention
      }
    }, intervalMs);
    if (this.pollTimer.unref) this.pollTimer.unref();
  }

  stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  addAdmin(res) {
    this.adminClients.add(res);
    return () => this.adminClients.delete(res);
  }

  addCustomer(userId, res) {
    if (!this.customerClients.has(userId)) {
      this.customerClients.set(userId, new Set());
    }
    const set = this.customerClients.get(userId);
    set.add(res);
    return () => {
      set.delete(res);
      if (set.size === 0) this.customerClients.delete(userId);
    };
  }

  _persist(targetRole, targetUserId, eventName, payload) {
    if (!this.db) return Promise.resolve();
    const p = this.db
      .run(
        `INSERT INTO domain_events (target_role, target_user_id, event_name, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        targetRole,
        targetUserId || null,
        eventName,
        JSON.stringify(payload),
        new Date().toISOString()
      )
      .catch(() => {})
      .finally(() => {
        this.pendingWrites.delete(p);
      });
    this.pendingWrites.add(p);
    return p;
  }

  async flushPending() {
    if (this.pendingWrites.size === 0) return;
    await Promise.allSettled([...this.pendingWrites]);
  }

  _writeToAdmins(eventName, payload) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of this.adminClients) {
      try {
        res.write(frame);
      } catch {
        this.adminClients.delete(res);
      }
    }
  }

  _writeToCustomer(userId, eventName, payload) {
    const set = this.customerClients.get(userId);
    if (!set) return;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of set) {
      try {
        res.write(frame);
      } catch {
        set.delete(res);
      }
    }
  }

  _writeToAllCustomers(eventName, payload) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const [, set] of this.customerClients) {
      for (const res of set) {
        try {
          res.write(frame);
        } catch {
          set.delete(res);
        }
      }
    }
  }

  emitToAdmins(eventName, payload) {
    this._persist('admin', null, eventName, payload).catch(() => {});
    if (!this.pollTimer) this._writeToAdmins(eventName, payload);
  }

  emitToCustomer(userId, eventName, payload) {
    this._persist('customer', userId, eventName, payload).catch(() => {});
    if (!this.pollTimer) this._writeToCustomer(userId, eventName, payload);
  }

  emitToAllCustomers(eventName, payload) {
    this._persist('all-customers', null, eventName, payload).catch(() => {});
    if (!this.pollTimer) this._writeToAllCustomers(eventName, payload);
  }
}

module.exports = { EventHub };
