import { useEffect, useRef } from "react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import "monaco-editor/esm/vs/basic-languages/python/python.contribution";
import "monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution";
import "monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution";
import "monaco-editor/esm/vs/basic-languages/html/html.contribution";
import "monaco-editor/esm/vs/basic-languages/css/css.contribution";
import "monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution";
import "monaco-editor/esm/vs/basic-languages/sql/sql.contribution";
import Worker from "monaco-editor/esm/vs/editor/editor.worker?worker";
(self as any).MonacoEnvironment = { getWorker: () => new Worker() };
export default function Editor({
  path,
  text,
  original,
  edit,
}: {
  path: string;
  text: string;
  original?: string;
  edit: (t: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const lang =
      (
        {
          py: "python",
          html: "html",
          ts: "typescript",
          tsx: "typescript",
          js: "javascript",
          css: "css",
          md: "markdown",
          sql: "sql",
        } as Record<string, string>
      )[path.split(".").pop()!] ?? "plaintext";
    const common = {
      theme: "vs-dark",
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: 14,
      scrollBeyondLastLine: false,
      wordWrap: "on" as const,
    };
    const model = monaco.editor.createModel(text, lang);
    const listener = model.onDidChangeContent(() => edit(model.getValue()));
    if (original !== undefined) {
      const before = monaco.editor.createModel(original, lang);
      const diff = monaco.editor.createDiffEditor(host.current!, {
        ...common,
        readOnly: true,
        renderSideBySide: false,
      });
      diff.setModel({ original: before, modified: model });
      return () => {
        listener.dispose();
        diff.dispose();
        model.dispose();
        before.dispose();
      };
    }
    const instance = monaco.editor.create(host.current!, {
      ...common,
      ariaLabel: "Project editor",
      model,
    });
    return () => {
      listener.dispose();
      instance.dispose();
      model.dispose();
    };
  }, [original]);
  return <div ref={host} className="monacoHost" />;
}
