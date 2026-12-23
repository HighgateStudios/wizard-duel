// Synthesizes every sound off the main thread and hands the finished samples over one by one.
import { JOBS, render } from './sounds';
const port = self as unknown as Worker;
for (const job of JOBS) { const d = render(job); port.postMessage(d, [d.data.buffer]); }
port.postMessage(null);
