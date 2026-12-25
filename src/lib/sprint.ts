/** The daily challenge: a minute of mental math. */
export const SECONDS = 60
/** Right answers it takes to walk the whole way to the oasis. */
export const GOAL = 20

export interface Question {
  text: string
  answer: number
}

/** A question that gets harder with every right answer. `random` returns 0 up to 1, like Math.random. */
export function makeQuestion(score: number, random: () => number = Math.random): Question {
  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1))
  const level = score < 6 ? 0 : score < 13 ? 1 : 2
  const kind = int(0, level === 0 ? 3 : 4)
  if (kind === 0) {
    const [a, b] = [int(12, [60, 200, 600][level]!), int(11, [40, 150, 400][level]!)]
    return { text: `${a} + ${b}`, answer: a + b }
  }
  if (kind === 1) {
    const [b, left] = [int(8, [40, 140, 400][level]!), int(6, [50, 150, 400][level]!)]
    return { text: `${b + left} − ${b}`, answer: left }
  }
  if (kind === 2) {
    const [a, b] = [int(3, [9, 12, 15][level]!), int([3, 11, 13][level]!, [12, 25, 45][level]!)]
    return { text: `${a} × ${b}`, answer: a * b }
  }
  if (kind === 3) {
    const [b, answer] = [int(3, [9, 12, 15][level]!), int(4, [12, 25, 40][level]!)]
    return { text: `${b * answer} ÷ ${b}`, answer }
  }
  const percent = 5 * int(1, 15)
  const of = 20 * int(2, level === 1 ? 10 : 25)
  return { text: `${percent}% of ${of}`, answer: (percent * of) / 100 }
}

const KEY = 'lit.sprint.best'

/** The best score on this device. Storage can be blocked, so it is allowed to be missing. */
export function readBest(): number {
  try {
    return Number(localStorage.getItem(KEY)) || 0
  } catch {
    return 0
  }
}

export function saveBest(score: number) {
  try {
    localStorage.setItem(KEY, String(score))
  } catch {
    // Playing still works; the best just isn't remembered.
  }
}
