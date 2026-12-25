import { expect, it } from 'vitest'
import { makeQuestion } from './sprint'

const solve = (text: string) => {
  const [a, op, b] = text.replace('% of', ' %').split(/\s+/) as [string, string, string]
  const [x, y] = [Number(a), Number(b)]
  return { '+': x + y, '−': x - y, '×': x * y, '÷': x / y, '%': (x * y) / 100 }[op]
}

it('asks questions whose answers are right, whole and not negative at every level', () => {
  const kinds = new Set<string>()
  for (let i = 0; i < 3000; i++) {
    const q = makeQuestion(i % 30)
    expect(solve(q.text)).toBe(q.answer)
    expect(Number.isInteger(q.answer) && q.answer >= 0).toBe(true)
    kinds.add(q.text.replace(/\d+/g, ''))
  }
  expect(kinds.size).toBe(5)
})
