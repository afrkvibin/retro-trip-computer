interface MessageLineProps {
  message: string;
}

export function MessageLine({ message }: MessageLineProps) {
  const scrolling = message.length > 20;
  return (
    <div className="message-line" data-testid="message-line" role="status">
      <div
        data-testid="message-text"
        className={scrolling ? 'message-line__text is-scrolling' : 'message-line__text'}
      >
        <span>{message}</span>
        {scrolling ? <span aria-hidden="true">{message}</span> : null}
      </div>
    </div>
  );
}
