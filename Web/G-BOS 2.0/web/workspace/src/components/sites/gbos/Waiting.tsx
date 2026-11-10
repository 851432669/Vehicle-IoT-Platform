/** 使用原版英文动画提示请求尚未完成；读屏器仍能读取当前操作说明。 */
export function Waiting({ label = "正在加载" }: { label?: string }) {
  return (
    <div className="gbos-generating" role="status" aria-label={label}>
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
