/** 仅在实际等待超过短延迟时显示；默认限定在所在内容区。 */
export function Waiting({ label = "正在加载", fullscreen = false, immediate = false }: { label?: string; fullscreen?: boolean; immediate?: boolean }) {
  return (
    <div className={"gbos-generating" + (fullscreen ? " gbos-generating--fullscreen" : "") + (immediate ? " gbos-generating--immediate" : "")} role="status" aria-label={label}>
      <div className="gbos-generating-wrapper" aria-hidden="true">
        {Array.from("Generating...").map((letter, i) => (
          <span className="gbos-generating-letter" key={i}>
            {letter}
          </span>
        ))}
        <div className="gbos-generating-circle" />
      </div>
    </div>
  );
}
