export function stream(res, load, authorized) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no",
  });
  res.write(": ready\n\n");
  let previous = {},
    timer,
    lastSample;
  async function tick() {
    try {
      if (!authorized()) return res.end("event: expired\ndata: {}\n\n");
      const current = await load();
      if (!authorized() || res.destroyed) return res.end();
      const changes = {};
      for (const [key, value] of Object.entries(current)) {
        // Send a full series on connect and only new points while the tab stays open.
        if (key === "history") {
          const index =
            lastSample == null ? -1 : value.findIndex((point) => point.time === lastSample);
          if (index < 0) changes.history = value;
          else if (index < value.length - 1) changes.newPoints = value.slice(index + 1);
          lastSample = value.at(-1)?.time;
          continue;
        }
        const json = JSON.stringify(value);
        if (previous[key] !== json) changes[key] = value;
        previous[key] = json;
      }
      if (!res.write("data: " + JSON.stringify(changes) + "\n\n")) return res.end();
      timer = setTimeout(tick, 5000);
    } catch {
      res.end();
    }
  }
  res.once("close", () => clearTimeout(timer));
  tick();
}
