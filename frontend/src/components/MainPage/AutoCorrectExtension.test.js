import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import AutoCorrectExtension from "./AutoCorrectExtension";

test.each([
  ["Im", " ", "I'm "],
  ["dont", ",", "don't,"],
  ["I'm", " ", "I'm "],
  ["I’m", " ", "I’m "],
])("keeps typing after %s and its delimiter", (word, delimiter, expected) => {
  const editor = new Editor({
    extensions: [StarterKit, AutoCorrectExtension],
    content: "<p>Today: here</p>",
  });
  try {
    editor.commands.setTextSelection(7);
    editor.commands.insertContent(" " + word);
    const { view } = editor;
    const { from, to } = view.state.selection;
    const handled = view.someProp("handleTextInput", handler =>
      handler(view, from, to, delimiter, () =>
        view.state.tr.insertText(delimiter, from, to)
      )
    );
    if (!handled) view.dispatch(view.state.tr.insertText(delimiter, from, to));
    editor.commands.insertContent("still");
    expect(editor.getText()).toBe("Today: " + expected + "still here");
  } finally {
    editor.destroy();
  }
});
