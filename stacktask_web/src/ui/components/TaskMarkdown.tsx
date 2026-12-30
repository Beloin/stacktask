import type { ReactNode } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Components } from 'react-markdown';

const components: Components = {
  a(props) {
    const { children, href } = props;
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2 break-words">
        {children}
      </a>
    );
  },
  p(props) {
    return <p className="my-2 leading-relaxed whitespace-pre-wrap break-words">{props.children}</p>;
  },
  ul(props) {
    return <ul className="my-2 ml-5 list-disc space-y-1">{props.children}</ul>;
  },
  ol(props) {
    return <ol className="my-2 ml-5 list-decimal space-y-1">{props.children}</ol>;
  },
  li(props) {
    return <li className="leading-relaxed break-words">{props.children}</li>;
  },
  strong(props) {
    return <strong className="font-semibold text-text">{props.children}</strong>;
  },
  em(props) {
    return <em className="italic">{props.children}</em>;
  },
  code(props) {
    const { children, className } = props;
    const text = String(children ?? '').replace(/\n$/, '');
    const isBlock = /language-/.test(className ?? '') || String(children ?? '').includes('\n');
    if (isBlock) {
      return (
        <code className={`block whitespace-pre overflow-x-auto rounded-lg border border-border bg-bg/80 p-3 text-[13px] leading-5 text-text ${className ?? ''}`.trim()}>
          {text}
        </code>
      );
    }
    return <code className="rounded border border-border bg-bg/80 px-1.5 py-0.5 text-[0.9em] text-text">{children}</code>;
  },
  pre(props) {
    return <pre className="my-3 overflow-x-auto">{props.children}</pre>;
  },
  blockquote(props) {
    return <blockquote className="my-2 border-l-2 border-border pl-3 text-muted">{props.children}</blockquote>;
  },
  h1(props) { return <h1 className="mt-3 mb-2 text-xl font-semibold">{props.children}</h1>; },
  h2(props) { return <h2 className="mt-3 mb-2 text-lg font-semibold">{props.children}</h2>; },
  h3(props: { children?: ReactNode }) { return <h3 className="mt-2 mb-1 text-base font-semibold">{props.children}</h3>; },
  hr() { return <hr className="my-3 border-border" />; },
};

export function TaskMarkdown(props: { text: string; className?: string }) {
  const text = props.text ?? '';
  if (!text.trim()) return null;
  return (
    <div className={['task-markdown text-sm text-muted', props.className].filter(Boolean).join(' ')}>
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={components}
      >
        {text}
      </Markdown>
    </div>
  );
}
