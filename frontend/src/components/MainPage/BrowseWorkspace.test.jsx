import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { NotebookPickerPanel } from "./BrowseWorkspace";

jest.mock("html-react-parser", () => value => value);

const notebooks = {
  10: { id: 10, name: "Work" },
  20: { id: 20, name: "Personal" },
};

const notes = {
  1: {
    id: 1,
    notebookId: 10,
    title: "Work note",
    content: "<p>Work details</p>",
    createdAt: "2026-07-23T12:00:00.000Z",
    updatedAt: "2026-07-23T12:00:00.000Z",
  },
  2: {
    id: 2,
    notebookId: 20,
    title: "Personal note",
    content: "<p>Personal details</p>",
    createdAt: "2026-07-23T11:00:00.000Z",
    updatedAt: "2026-07-23T11:00:00.000Z",
  },
};

function renderPicker() {
  return render(
    <NotebookPickerPanel
      notebooks={notebooks}
      notes={notes}
      onOpenNotebook={jest.fn()}
      onOpenNote={jest.fn()}
      onCreateNote={jest.fn()}
      onCreateNotebook={jest.fn()}
    />
  );
}

function pickerWithNotes(nextNotes) {
  return (
    <NotebookPickerPanel
      notebooks={notebooks}
      notes={nextNotes}
      onOpenNotebook={jest.fn()}
      onOpenNote={jest.fn()}
      onCreateNote={jest.fn()}
      onCreateNotebook={jest.fn()}
    />
  );
}

test("moves notebook navigation into a rail while a preview is open", () => {
  const { container } = renderPicker();

  fireEvent.click(screen.getByRole("button", { name: /Work 1 notes/i }));

  expect(
    container.querySelector(".notebookPickerWorkspace.is-previewing")
  ).not.toBeNull();
  expect(
    screen
      .getByRole("button", { name: /Work 1 notes/i })
      .getAttribute("aria-pressed")
  ).toBe("true");
  expect(screen.getAllByText("Work details")).toHaveLength(2);

  fireEvent.click(screen.getByRole("button", { name: /Personal 1 notes/i }));
  expect(screen.getAllByText("Personal details")).toHaveLength(2);
});

test("restores the full notebook grid from the preview rail", () => {
  const { container } = renderPicker();

  fireEvent.click(screen.getByRole("button", { name: /Work 1 notes/i }));
  fireEvent.click(
    screen.getByRole("button", { name: /All notebooks/i })
  );

  expect(
    container.querySelector(".notebookPickerWorkspace.is-previewing")
  ).toBeNull();
  expect(
    screen.queryByRole("button", { name: /All notebooks/i })
  ).toBeNull();
});

test("refreshes an open preview when notes change", () => {
  const { rerender } = render(pickerWithNotes({}));

  fireEvent.click(screen.getByRole("button", { name: /No notebook 0 notes/i }));
  expect(screen.getByText("No notes yet.")).not.toBeNull();

  rerender(
    pickerWithNotes({
      3: {
        id: 3,
        notebookId: null,
        title: "New unassigned note",
        content: "<p>Loaded after preview opened</p>",
        createdAt: "2026-07-23T13:00:00.000Z",
        updatedAt: "2026-07-23T13:00:00.000Z",
      },
    })
  );

  expect(screen.getAllByText("New unassigned note")).toHaveLength(2);
  expect(screen.getAllByText("Loaded after preview opened")).toHaveLength(2);
});

test("sorts preview notes and displays the corresponding date beside each title", () => {
  const newerEdit = "2026-07-24T12:00:00.000Z";
  const newerCreation = "2026-07-23T14:00:00.000Z";
  render(
    pickerWithNotes({
      1: { ...notes[1], updatedAt: newerEdit },
      2: {
        ...notes[2],
        notebookId: 10,
        createdAt: newerCreation,
        updatedAt: newerCreation,
        title: "Second work note",
      },
    })
  );

  fireEvent.click(screen.getByRole("button", { name: /Work 2 notes/i }));
  const list = screen.getByRole("list");
  const firstTitle = () => list.querySelector(".notebookPreviewItemTitle").textContent;
  const firstDate = () => list.querySelector("time").dateTime;

  expect(firstTitle()).toBe("Work note");
  expect(firstDate()).toBe(newerEdit);

  const sort = screen.getByRole("button", { name: "Sort by Date edited" });
  fireEvent.click(sort);
  fireEvent.click(screen.getByRole("button", { name: "Date created" }));
  expect(sort.getAttribute("aria-expanded")).toBe("false");
  expect(firstTitle()).toBe("Second work note");
  expect(firstDate()).toBe(newerCreation);
});

test("keeps dragged notebooks ahead of the creation-date order and can reset it", () => {
  const userId = 314;
  const storageKey = `clevernote:notebook-order:${userId}`;
  const datedNotebooks = {
    10: { ...notebooks[10], createdAt: "2026-07-24T12:00:00.000Z" },
    20: { ...notebooks[20], createdAt: "2026-07-23T12:00:00.000Z" },
  };
  const openRail = notebookList => {
    const view = render(
      <NotebookPickerPanel userId={userId} notebooks={notebookList} notes={notes} />
    );
    fireEvent.click(screen.getByRole("button", { name: /Work 1 notes/i }));
    return view;
  };
  const railNames = () =>
    Array.from(document.querySelectorAll(".notebookPickerCardName"), card => card.textContent);

  const { unmount } = openRail(datedNotebooks);
  expect(railNames()).toEqual(["All notes", "No notebook", "Work", "Personal"]);
  const dataTransfer = { setData: jest.fn(), setDragImage: jest.fn() };
  const handles = screen.getAllByTitle("Drag to reorder");
  fireEvent.dragStart(handles[1], { dataTransfer });
  fireEvent.dragOver(handles[0], { dataTransfer });
  fireEvent.drop(handles[0], { dataTransfer });
  expect(railNames()).toEqual(["All notes", "No notebook", "Personal", "Work"]);
  unmount();

  openRail({
    ...datedNotebooks,
    30: { id: 30, name: "New", createdAt: "2026-07-25T12:00:00.000Z" },
  });
  expect(railNames()).toEqual(["All notes", "No notebook", "Personal", "New", "Work"]);
  fireEvent.click(screen.getByRole("button", { name: "Reset to date created" }));
  expect(railNames()).toEqual(["All notes", "No notebook", "New", "Work", "Personal"]);
  window.localStorage.removeItem(storageKey);
});
