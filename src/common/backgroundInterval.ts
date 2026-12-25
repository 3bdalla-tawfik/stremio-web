// Browsers slow the timers of a covered or minimized window, down to once a minute. Worker timers keep their pace.
const WORKER_SOURCE = 'onmessage = ({ data }) => setInterval(() => postMessage(null), data);';

// Like setInterval, but also reliable while the window is in the background. Returns a function that stops it.
export default function backgroundInterval(callback: () => void, delay: number) {
    const address = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
    const worker = new Worker(address);
    let fallback: number | undefined;
    worker.onmessage = callback;
    worker.onerror = (event) => {
        console.error('Background timer:', event.message);
        worker.terminate();
        fallback ??= window.setInterval(callback, delay);
    };
    worker.postMessage(delay);
    return () => {
        worker.terminate();
        window.clearInterval(fallback);
        URL.revokeObjectURL(address);
    };
}
