declare module "react-syntax-highlighter" {
  import type * as React from "react";

  export interface SyntaxHighlighterProps {
    language?: string;
    style?: Record<string, React.CSSProperties>;
    customStyle?: React.CSSProperties;
    wrapLongLines?: boolean;
    showLineNumbers?: boolean;
    children: string | string[];
  }

  export const Prism: React.ComponentType<SyntaxHighlighterProps>;
  const SyntaxHighlighter: React.ComponentType<SyntaxHighlighterProps>;
  export default SyntaxHighlighter;
}

declare module "react-syntax-highlighter/dist/esm/styles/prism" {
  import type * as React from "react";
  export const oneDark: Record<string, React.CSSProperties>;
  export const oneLight: Record<string, React.CSSProperties>;
}
