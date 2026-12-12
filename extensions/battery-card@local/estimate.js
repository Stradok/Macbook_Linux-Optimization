// Pure battery maths, no GNOME imports, so node can test it.
export const MIN_SAMPLES = 20;       // 10 minutes at one sample per 30 s
export const MAX_WEIGHT = 2880;      // about a day of samples; older use fades out
const MIN_WATTS = 1;
const MAX_WATTS = 100;

const isDraw = watts => watts > MIN_WATTS && watts < MAX_WATTS;

// upower history lines are "unixtime\twatts\tstate".
export function historyWatts(text, sinceSeconds) {
    const draws = text.split('\n')
        .map(line => line.split('\t'))
        .filter(([time, watts, state]) =>
            state === 'discharging' && Number(time) >= sinceSeconds && isDraw(Number(watts)))
        .map(([, watts]) => Number(watts));
    return draws.length ? draws.reduce((sum, w) => sum + w, 0) / draws.length : null;
}

export function addSample(modes, mode, watts) {
    if (!isDraw(watts))
        return modes;
    const {mean, count} = modes[mode] ?? {mean: 0, count: 0};
    const weight = Math.min(count + 1, MAX_WEIGHT);
    return {...modes, [mode]: {mean: mean + (watts - mean) / weight, count: weight}};
}

// A mode's average draw, or null until it has been watched long enough to trust.
export function learnedWatts(modes, mode) {
    return modes[mode]?.count >= MIN_SAMPLES ? modes[mode].mean : null;
}

export function formatHours(wattHours, watts) {
    const minutes = Math.round(wattHours / watts * 60);
    return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}
