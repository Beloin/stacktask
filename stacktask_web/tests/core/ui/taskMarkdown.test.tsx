import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TaskMarkdown } from '../../../src/ui/components/TaskMarkdown';

describe('TaskMarkdown', () => {
  it('renders emphasis', () => {
    render(<TaskMarkdown text={'**bold** and *italic*'} />);
    const bold = screen.getByText('bold');
    expect(bold.tagName).toBe('STRONG');
    const italic = screen.getByText('italic');
    expect(italic.tagName).toBe('EM');
  });

  it('renders fenced code and inline code', () => {
    const { container } = render(<TaskMarkdown text={'Use `npm test`.\n\n```ts\nconst x = 1;\nconsole.log(x);\n```'} />);
    expect(screen.getByText('npm test').tagName).toBe('CODE');
    const block = container.querySelector('pre code');
    expect(block).not.toBeNull();
    expect(block?.textContent).toContain('const x = 1;');
    expect(block?.textContent).toContain('console.log(x);');
  });

  it('renders unordered and ordered lists', () => {
    const { container } = render(<TaskMarkdown text={'- first\n- second\n\n1. one\n2. two'} />);
    expect(container.querySelectorAll('ul li')).toHaveLength(2);
    expect(container.querySelectorAll('ol li')).toHaveLength(2);
    expect(screen.getByText('first')).toBeInTheDocument();
    expect(screen.getByText('two')).toBeInTheDocument();
  });

  it('renders links with safe target/rel', () => {
    render(<TaskMarkdown text={'See [docs](https://example.com/docs).'} />);
    const link = screen.getByRole('link', { name: 'docs' });
    expect(link).toHaveAttribute('href', 'https://example.com/docs');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('auto-links bare URLs', () => {
    render(<TaskMarkdown text={'Visit https://example.com/path'} />);
    const link = screen.getByRole('link', { name: 'https://example.com/path' });
    expect(link).toHaveAttribute('href', 'https://example.com/path');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('keeps raw HTML inert', () => {
    const { container } = render(<TaskMarkdown text={'Before <script>alert("x")</script><img src=x onerror=alert(1)> after'} />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.innerHTML).not.toContain('<script');
    expect(container.innerHTML).not.toContain('onerror');
    expect(container.textContent).toContain('Before');
    expect(container.textContent).toContain('after');
  });

  it('renders nothing for empty content', () => {
    const { container } = render(<TaskMarkdown text={'   \n  '} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders plain text unchanged', () => {
    render(<TaskMarkdown text={'Just plain text line'} />);
    expect(screen.getByText('Just plain text line')).toBeInTheDocument();
  });

  it('compact variant renders inline markdown without block code or large headings', () => {
    const { container } = render(<TaskMarkdown compact text={'**bold** `npm test` [docs](https://example.com)\n\n```ts\nconst x = 1;\n```\n\n# Heading'} />);
    expect(container.firstElementChild).toHaveClass('task-markdown-compact');
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByText('npm test').tagName).toBe('CODE');
    expect(screen.getByRole('link', { name: 'docs' })).toHaveAttribute('href', 'https://example.com');
    expect(container.querySelector('pre')).toBeNull();
    expect(container.querySelector('h1')).toHaveClass('text-sm');
    expect(screen.getByText(/const x = 1/).tagName).toBe('CODE');
  });
});
