interface Props {
  text: string
  onComplete: () => void
}

export default function TornNotice({ text, onComplete }: Props) {
  return (
    <div className="absolute inset-0 z-50 grid place-items-center p-4">
      <div className="w-full max-w-sm border border-stone-500 bg-stone-200 p-6 text-stone-950 shadow-xl">
        <p className="whitespace-pre-line text-center leading-relaxed">{text}</p>
        <button
          type="button"
          autoFocus
          onClick={onComplete}
          className="mt-6 block w-full rounded border border-stone-600 px-4 py-2 hover:bg-stone-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          계속
        </button>
      </div>
    </div>
  )
}
