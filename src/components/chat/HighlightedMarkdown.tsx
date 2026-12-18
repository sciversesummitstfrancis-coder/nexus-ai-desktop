import "highlight.js/styles/github-dark.css";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import { MD_COMPONENTS, REMARK_PLUGINS } from "./MarkdownBody";

const REHYPE_PLUGINS = [rehypeHighlight];

export default function HighlightedMarkdown({ content }: { content: string }) {
  return (
    <ReactMarkdown remarkPlugins={REMARK_PLUGINS} rehypePlugins={REHYPE_PLUGINS} components={MD_COMPONENTS}>
      {content}
    </ReactMarkdown>
  );
}
