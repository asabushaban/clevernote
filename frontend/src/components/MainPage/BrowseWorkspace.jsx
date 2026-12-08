import React, { useEffect, useMemo, useRef, useState } from "react";
import parseHtml from "html-react-parser";
import { prettyDateMaker } from "../../helpers";
import {
  ALL_NOTES,
  NO_NOTEBOOK,
  collectionLabel,
  isVirtualCollection,
  notesInCollection,
} from "./noteCollections";

function textPreview(html, max = 96) {
  if (!html) return "";
  const t = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

function noteTimestamp(note, sortBy) {
  const date = sortBy === "createdAt" ? note.createdAt : note.updatedAt || note.createdAt;
  const timestamp = Date.parse(date);
  return Number.isFinite(timestamp) ? timestamp : -Infinity;
}

function sortNotesByDate(list, sortBy = "updatedAt") {
  return [...list].sort(
    (a, b) => noteTimestamp(b, sortBy) - noteTimestamp(a, sortBy)
  );
}

const previewDateFormat = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
});

const previewSortOptions = [
  ["createdAt", "Date created"],
  ["updatedAt", "Date edited"],
];

function PreviewSort({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);

  const closeAndFocus = () => {
    setOpen(false);
    triggerRef.current.focus();
  };

  return (
    <div
      className="notebookPreviewSort"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={event => {
        if (open && event.key === "Escape") {
          event.stopPropagation();
          closeAndFocus();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="notebookPreviewSortTrigger"
        aria-expanded={open}
        onClick={event => {
          event.currentTarget.focus();
          setOpen(previous => !previous);
        }}
      >
        <span className="notebookPreviewSortLabel">Sort by</span>
        {previewSortOptions.find(([key]) => key === value)[1]}
      </button>
      {open && (
        <div className="notebookPreviewSortMenu" role="group" aria-label="Sort options">
          {previewSortOptions.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={value === key}
              onClick={() => {
                onChange(key);
                closeAndFocus();
              }}
            >
              {label}
              {value === key && <span aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function NotebookPickerPanel({
  notebooks,
  notes,
  userId,
  onOpenNotebook,
  onOpenNote,
  onCreateNote,
  onCreateNotebook,
}) {
  const [expandedKey, setExpandedKey] = useState(null);
  const [activePreviewNoteByKey, setActivePreviewNoteByKey] = useState({});
  const [previewContext, setPreviewContext] = useState(null);
  const [previewSortBy, setPreviewSortBy] = useState("updatedAt");
  const [isAddNotebookOpen, setIsAddNotebookOpen] = useState(false);
  const [newNotebookName, setNewNotebookName] = useState("");
  const [createError, setCreateError] = useState("");
  const [isCreatingNotebook, setIsCreatingNotebook] = useState(false);
  const list = useMemo(() => Object.values(notebooks), [notebooks]);
  const orderKey = userId == null ? null : `clevernote:notebook-order:${userId}`;
  const [preferredOrder, setPreferredOrder] = useState(() => {
    try {
      const saved = orderKey && JSON.parse(window.localStorage.getItem(orderKey));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const draggedNotebook = useRef(null);
  const [dropTarget, setDropTarget] = useState(null);
  const railList = useMemo(() => {
    const ranks = new Map(preferredOrder.map((id, index) => [id, index]));
    return [...list].sort((a, b) => {
      const rankA = ranks.get(a.id) ?? Infinity;
      const rankB = ranks.get(b.id) ?? Infinity;
      if (rankA !== rankB) return rankA - rankB;
      return (
        noteTimestamp(b, "createdAt") - noteTimestamp(a, "createdAt") ||
        b.id - a.id
      );
    });
  }, [list, preferredOrder]);

  const saveNotebookOrder = order => {
    setPreferredOrder(order);
    try {
      if (orderKey) window.localStorage.setItem(orderKey, JSON.stringify(order));
    } catch {
      // Keep the current order available if browser storage is unavailable.
    }
  };

  const moveNotebook = (id, targetId) => {
    const order = railList.map(notebook => notebook.id);
    const from = order.indexOf(id);
    const to = order.indexOf(targetId);
    if (from < 0 || to < 0 || from === to) return;

    const rankedCount = preferredOrder.filter(notebookId => notebooks[notebookId]).length;
    order.splice(from, 1);
    order.splice(to, 0, id);
    saveNotebookOrder(order.slice(0, Math.max(rankedCount, to + 1)));
  };

  const endNotebookDrag = () => {
    draggedNotebook.current = null;
    setDropTarget(null);
  };

  const handleAddNotebookSubmit = async e => {
    e.preventDefault();
    const name = newNotebookName.trim();
    if (!name) {
      setCreateError("Notebook name is required.");
      return;
    }
    if (name.length > 60) {
      setCreateError("Notebook name must be 60 characters or fewer.");
      return;
    }

    setIsCreatingNotebook(true);
    setCreateError("");
    try {
      const result = await onCreateNotebook?.(name);
      if (result?.ok === false) {
        setCreateError(result.error || "Could not create notebook.");
      } else {
        setNewNotebookName("");
        setIsAddNotebookOpen(false);
      }
    } catch {
      setCreateError("Could not create notebook.");
    } finally {
      setIsCreatingNotebook(false);
    }
  };

  const togglePreview = ({ key, openCtx }) => {
    if (expandedKey === key) {
      setExpandedKey(null);
      setPreviewContext(null);
      return;
    }
    setExpandedKey(key);
    setPreviewContext({
      key,
      openCtx,
      label:
        openCtx?.type === "allNotes"
          ? "All notes"
          : openCtx?.type === "noNotebook"
          ? "No notebook"
          : openCtx?.notebook?.name || "Notebook",
    });
  };

  const closePreview = () => {
    setExpandedKey(null);
    setPreviewContext(null);
  };

  const renderPreviewPanel = context => {
    if (!context) return null;
    const { key, openCtx, label } = context;
    const collection =
      openCtx?.type === "allNotes"
        ? ALL_NOTES
        : openCtx?.type === "noNotebook"
        ? NO_NOTEBOOK
        : openCtx?.notebook;
    const scoped = notesInCollection(notes, collection);
    const sorted = sortNotesByDate(scoped, previewSortBy);
    const firstNoteId = sorted[0]?.id || null;
    const activeNoteId = activePreviewNoteByKey[key] || firstNoteId;
    const activeNote =
      sorted.find(n => n.id === activeNoteId) || sorted[0] || null;

    const onHoverNote = note => {
      setActivePreviewNoteByKey(prev => ({ ...prev, [key]: note.id }));
    };

    return (
      <div
        className="notebookPreviewPanel"
        role="region"
        aria-label={`Preview notes in ${label}`}
      >
        <div className="notebookPreviewPanelHeader">
          <p className="notebookPreviewPopoverTitle">
            {sorted.length} note{sorted.length === 1 ? "" : "s"} in this{" "}
            {openCtx?.type === "notebook" ? "notebook" : "collection"}
          </p>
          {sorted.length > 0 && (
            <PreviewSort
              key={key}
              value={previewSortBy}
              onChange={setPreviewSortBy}
            />
          )}
          <button
            type="button"
            className="uiButton uiButtonGhost notebookPreviewOpenNotebookBtn"
            onClick={() =>
              onOpenNotebook(
                openCtx?.type === "allNotes"
                  ? ALL_NOTES
                  : openCtx?.type === "noNotebook"
                  ? NO_NOTEBOOK
                  : openCtx?.notebook
              )
            }
          >
            Open {openCtx?.type === "notebook" ? "notebook" : "collection"}
          </button>
        </div>
        {sorted.length === 0 ? (
          <div className="notebookPreviewEmpty">
            No notes yet
            {openCtx?.type === "notebook"
              ? " - create one inside this notebook."
              : "."}
          </div>
        ) : (
          <div className="notebookPreviewLayout">
            <ul className="notebookPreviewList notebookPreviewList--left">
              {sorted.map(n => {
                const timestamp = noteTimestamp(n, previewSortBy);
                return (
                  <li key={n.id} className="notebookPreviewItem">
                    <button
                      type="button"
                      className={`notebookPreviewItemBtn${
                        n.id === activeNote?.id ? " is-active" : ""
                      }`}
                      onMouseEnter={() => onHoverNote(n)}
                      onFocus={() => onHoverNote(n)}
                      onClick={() => onOpenNote(n, openCtx)}
                    >
                      <span className="notebookPreviewItemHeading">
                        <span className="notebookPreviewItemTitle">{n.title}</span>
                        {Number.isFinite(timestamp) && (
                          <time
                            className="notebookPreviewItemDate"
                            dateTime={new Date(timestamp).toISOString()}
                          >
                            {previewDateFormat.format(timestamp)}
                          </time>
                        )}
                      </span>
                      <span className="notebookPreviewItemSnippet">
                        {textPreview(n.content, 54) || "Empty note"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="notebookPreviewFocus">
              <h4 className="notebookPreviewFocusTitle">
                {activeNote?.title || "Untitled note"}
              </h4>
              <p className="notebookPreviewFocusSnippet">
                {textPreview(activeNote?.content, 5000) || "This note is empty."}
              </p>
              <button
                type="button"
                className="uiButton uiButtonPrimary notebookPreviewOpenBtn"
                onClick={() => activeNote && onOpenNote(activeNote, openCtx)}
              >
                Open note
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={`browsePanel browsePanel--notebooks${
        previewContext ? " is-previewing" : ""
      }`}
    >
      <header className="browsePanelHeader">
        <div className="browsePanelHeaderText">
          <h2 className="browsePanelTitle">Notebooks</h2>
          <p className="browsePanelSubtitle">
            Open a notebook for its list, or use preview to jump directly to a
            note. All notes and No notebook are collections, not notebooks.
          </p>
        </div>
        <div className="browsePanelQuickActions">
          <button
            type="button"
            className="uiButton uiButtonGhost browsePanelAddNotebookBtn"
            onClick={() => {
              setIsAddNotebookOpen(open => !open);
              setCreateError("");
            }}
          >
            {isAddNotebookOpen ? "Close" : "Add notebook"}
          </button>
          <button
            type="button"
            className="uiButton uiButtonPrimary browsePanelAddNoteBtn"
            onClick={() => onCreateNote(ALL_NOTES)}
          >
            Add note
          </button>
        </div>
        {isAddNotebookOpen ? (
          <form
            className="browsePanelCreateNotebookForm"
            onSubmit={handleAddNotebookSubmit}
          >
            <input
              type="text"
              className="browsePanelCreateNotebookInput"
              placeholder="Notebook name"
              value={newNotebookName}
              onChange={e => setNewNotebookName(e.target.value)}
              maxLength={60}
              autoFocus
            />
            <button
              type="submit"
              className="uiButton uiButtonPrimary browsePanelCreateNotebookSubmit"
              disabled={isCreatingNotebook}
            >
              {isCreatingNotebook ? "Creating..." : "Create"}
            </button>
            <button
              type="button"
              className="uiButton uiButtonGhost browsePanelCreateNotebookCancel"
              onClick={() => {
                setIsAddNotebookOpen(false);
                setCreateError("");
                setNewNotebookName("");
              }}
              disabled={isCreatingNotebook}
            >
              Cancel
            </button>
          </form>
        ) : null}
        {createError ? (
          <p className="browsePanelCreateNotebookError" role="alert">
            {createError}
          </p>
        ) : null}
      </header>
      <div
        className={`notebookPickerWorkspace${
          previewContext ? " is-previewing" : ""
        }`}
      >
        <aside
          className="notebookPickerRail"
          aria-label={previewContext ? "Notebook navigation" : undefined}
        >
          {previewContext ? (
            <div className="notebookPickerRailHeader">
              <button
                type="button"
                className="uiButton uiButtonGhost notebookPickerBackToGrid"
                onClick={closePreview}
              >
                <span aria-hidden="true">←</span> All notebooks
              </button>
              <div className="notebookPickerRailOrder">
                {preferredOrder.length ? (
                  <button
                    type="button"
                    className="uiButton uiButtonGhost notebookPickerResetOrder"
                    onClick={() => saveNotebookOrder([])}
                  >
                    Reset to date created
                  </button>
                ) : (
                  <span className="notebookPickerRailHint">Date created · newest first</span>
                )}
              </div>
            </div>
          ) : null}
          <div className="notebookPickerGrid">
            <div className="notebookPickerCardWrap">
          <button
            type="button"
            className={`notebookPickerCard notebookPickerCard--all${
              expandedKey === "all" ? " is-active" : ""
            }`}
            aria-pressed={expandedKey === "all"}
            onClick={() =>
              togglePreview({
                key: "all",
                openCtx: { type: "allNotes" },
              })
            }
          >
            <span className="notebookPickerCardIcon" aria-hidden="true">
              <i className="far fa-sticky-note" />
            </span>
            <span className="notebookPickerCardName">All notes</span>
            <span className="notebookPickerCardMeta">
              {Object.keys(notes).length} notes
            </span>
          </button>
        </div>

        <div className="notebookPickerCardWrap">
          <button
            type="button"
            className={`notebookPickerCard notebookPickerCard--all${
              expandedKey === "none" ? " is-active" : ""
            }`}
            aria-pressed={expandedKey === "none"}
            onClick={() =>
              togglePreview({
                key: "none",
                openCtx: { type: "noNotebook" },
              })
            }
          >
            <span className="notebookPickerCardIcon" aria-hidden="true">
              <i className="far fa-folder-open" />
            </span>
            <span className="notebookPickerCardName">No notebook</span>
            <span className="notebookPickerCardMeta">
              {notesInCollection(notes, NO_NOTEBOOK).length} notes
            </span>
          </button>
        </div>

        {(previewContext ? railList : list).map((nb, index) => {
          const key = `nb-${nb.id}`;
          const scoped = notesInCollection(notes, nb);
          return (
            <div
              key={nb.id}
              className={`notebookPickerCardWrap${previewContext ? " notebookPickerReorderRow" : ""}${dropTarget === nb.id ? " is-drop-target" : ""}`}
              onDragOver={previewContext ? event => {
                if (draggedNotebook.current == null || draggedNotebook.current === nb.id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDropTarget(nb.id);
              } : undefined}
              onDrop={previewContext ? event => {
                if (draggedNotebook.current == null) return;
                event.preventDefault();
                moveNotebook(draggedNotebook.current, nb.id);
                endNotebookDrag();
              } : undefined}
            >
              <button
                type="button"
                className={`notebookPickerCard${
                  expandedKey === key ? " is-active" : ""
                }`}
                aria-pressed={expandedKey === key}
                onClick={() =>
                  togglePreview({
                    key,
                    openCtx: { type: "notebook", notebook: nb },
                  })
                }
              >
                <span className="notebookPickerCardIcon" aria-hidden="true">
                  <i className="fas fa-book" />
                </span>
                <span className="notebookPickerCardName">{nb.name}</span>
                <span className="notebookPickerCardMeta">
                  {scoped.length} notes
                </span>
              </button>
              {previewContext && railList.length > 1 && (
                <div className="notebookPickerReorderControls">
                  <span
                    className="notebookPickerDragHandle"
                    title="Drag to reorder"
                    aria-hidden="true"
                    draggable
                    onDragStart={event => {
                      draggedNotebook.current = nb.id;
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", String(nb.id));
                      const row = event.currentTarget.closest(".notebookPickerCardWrap");
                      event.dataTransfer.setDragImage(row, 12, 12);
                    }}
                    onDragEnd={endNotebookDrag}
                  >
                    ⠿
                  </span>
                  <button
                    type="button"
                    aria-label={`Move ${nb.name} earlier`}
                    disabled={index === 0}
                    onClick={() => moveNotebook(nb.id, railList[index - 1].id)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${nb.name} later`}
                    disabled={index === railList.length - 1}
                    onClick={() => moveNotebook(nb.id, railList[index + 1].id)}
                  >
                    ↓
                  </button>
                </div>
              )}
            </div>
          );
        })}
          </div>
        </aside>
        {previewContext ? (
          <div className="notebookPreviewStage">
            {renderPreviewPanel(previewContext)}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function NotesListPanel({
  selectedNotebook,
  notes,
  selectedNoteId,
  onBack,
  onSelectNote,
  onCreateNote,
  onNotebookMenu,
}) {
  const [page, setPage] = useState(1);
  const pageSize = 12;
  const title = collectionLabel(selectedNotebook);
  const list = useMemo(
    () => sortNotesByDate(notesInCollection(notes, selectedNotebook)),
    [notes, selectedNotebook]
  );

  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;
  const pageItems = list.slice(start, start + pageSize);

  useEffect(() => {
    setPage(1);
  }, [selectedNotebook]);

  return (
    <div className="browsePanel browsePanel--notes">
      <header className="browsePanelHeader browsePanelHeader--row">
        <button
          type="button"
          className="browseBackBtn"
          onClick={onBack}
          aria-label="Back to notebooks"
        >
          ←
        </button>
        <div className="browsePanelHeaderText">
          <h2 className="browsePanelTitle">{title}</h2>
          <p className="browsePanelSubtitle">
            {list.length} note{list.length === 1 ? "" : "s"}
          </p>
        </div>
        {!isVirtualCollection(selectedNotebook) ? (
          <button
            type="button"
            className="browseNotebookMenuBtn"
            aria-label="Notebook options"
            onClick={onNotebookMenu}
          >
            ⋮
          </button>
        ) : (
          <span className="browseNotebookMenuSpacer" />
        )}
      </header>

      <button
        type="button"
        className="uiButton uiButtonPrimary browseNewNoteBtn"
        onClick={() => onCreateNote(selectedNotebook)}
      >
        New note
      </button>

      <ul className="notesBrowseList">
        {pageItems.map(note => (
          <li key={note.id}>
            <button
              type="button"
              className={`notesBrowseRow${
                selectedNoteId === note.id ? " notesBrowseRow--active" : ""
              }`}
              onClick={() => onSelectNote(note)}
            >
              <span className="notesBrowseRowTitle">{note.title}</span>
              <span className="notesBrowseRowSnippet">
                {textPreview(note.content, 120) || "Empty note"}
              </span>
              <span className="notesBrowseRowDate">
                {parseHtml(prettyDateMaker(note?.createdAt).slice(0, 80))}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="notesBrowsePagination">
        <button
          type="button"
          className="uiButton uiButtonGhost notesPageBtn"
          disabled={currentPage <= 1}
          onClick={() => setPage(p => Math.max(1, p - 1))}
        >
          Previous
        </button>
        <span className="notesPageInfo">
          Page {currentPage} of {totalPages}
        </span>
        <button
          type="button"
          className="uiButton uiButtonGhost notesPageBtn"
          disabled={currentPage >= totalPages}
          onClick={() => setPage(p => Math.min(totalPages, p + 1))}
        >
          Next
        </button>
      </div>
    </div>
  );
}
