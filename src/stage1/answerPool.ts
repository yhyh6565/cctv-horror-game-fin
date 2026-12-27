// 171fef5의 endingKeywords 세 묶음. 매칭되지 않으면 두 승리 경로 모두에서 확인한 사실을 쓴다.
const ANSWERS = [
  { keywords: ['돌아가', '집', '원래 세계', '본래'], answer: '돌아갈 수 있다. 반드시.' },
  { keywords: ['살 수 있', '죽', '살아남'], answer: '살 수 있다.' },
  { keywords: ['브라운', '강아지'], answer: '잘 있다.' },
]

export const GLASS_LIMIT = 120
const characters = new Intl.Segmenter('ko', { granularity: 'grapheme' })
export function lengthOfQuestion(text: string) {
  return Array.from(characters.segment(text)).length
}

export function answerFor(text: string) {
  const normalized = text.normalize('NFC')
  return ANSWERS.find(({ keywords }) => keywords.some(k => normalized.includes(k)))?.answer
    ?? '너는 거울 속 손을 이겼다.'
}
