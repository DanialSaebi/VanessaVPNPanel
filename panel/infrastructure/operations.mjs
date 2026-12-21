import { read, control, now } from "./gateway.mjs";
const tasks = new Map();

// Short operations remain bound to the initiating session.
export function track(id, session, res) {
  if (!session || tasks.size >= 512 || !/^[a-f0-9]{32}$/.test(id)) return () => {};
  const task = { events: [], state: "running" };
  tasks.set(id, { session, task });
  res.once("finish", () => {
    task.state = res.statusCode < 400 ? "success" : "failed";
    task.time = now();
  });
  setTimeout(() => tasks.delete(id), 300000).unref();
  return (stage) => task.events.push({ stage, time: now() });
}
export function activity(id, session) {
  if (/^[a-f0-9]{32}$/.test(id)) {
    const record = tasks.get(id);
    return session && record?.session === session ? record.task : null;
  }
  // An opaque, short-lived receipt lets the initiating tab follow only this
  // operation when a panel restart has invalidated the administrator session.
  if (session || !/^[a-f0-9]{48}$/.test(id)) return null;
  for (const name of ["status", "domains"]) {
    try {
      const job = JSON.parse(read(control + name));
      if (job.id === id && now() - job.time < 3600)
        return { state: job.state, events: job.events, time: job.time, failure: job.failure };
    } catch {}
  }
  return null;
}
