import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useDispatch, useSelector } from "react-redux";
import "./MainPage.css";
import { createNote, getNotes, editNote, deleteNote } from "../../store/notes";
import { createNotebook, getNotebooks } from "../../store/notebooks";
import SideNav from "./SideNav";
import NoteEditor from "./NoteEditor";
import NoteNotebookPicker from "./NoteNotebookPicker";
import {
  setSelectedNote,
  updateSelectedNoteContent,
  updateSelectedNoteTitle,
  updateSelectedNoteNotebookId,
} from "../../store/selectedNote";
import { setSelectedNotebook } from "../../store/selectedNotebook";
import { findUpdate, prettyDateMaker } from "../../helpers";
import NotebookModal from "../Modal";
import {
  NotebookPickerPanel,
  NotesListPanel,
} from "./BrowseWorkspace";
import {
  ALL_NOTES,
  NO_NOTEBOOK,
  collectionLabel,
  notebookIdForCollection,
} from "./noteCollections";

function plainFromHtml(html) {
  if (!html) return "";
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function MainPage() {
  const dispatch = useDispatch();

  const sessionUser = useSelector(state => state.session.user);
  const notes = useSelector(state => state.notes);
  const notebooks = useSelector(state => state.notebooks);
  const selectedNote = useSelector(state => state?.selectedNote);
  const selectedNotebook =
    useSelector(state => state?.selectedNotebook) || ALL_NOTES;

  const [appPhase, setAppPhase] = useState("notebooks");

  const [noteContent, setNoteContent] = useState("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteNotebookId, setNoteNotebookId] = useState(null);

  const [error] = useState("");

  const [open, setOpen] = useState(false);

  const [searchInput, setSearchInput] = useState("");

  const [saveStatus, setSaveStatus] = useState("idle");

  const [navPinned, setNavPinned] = useState(false);
  const [navHovered, setNavHovered] = useState(false);
  const navLeaveTimerRef = useRef(null);

  const lastSavedRef = useRef({
    id: null,
    title: "",
    content: "",
    notebookId: null,
  });
  const skipNextAutosaveRef = useRef(false);
  const selectedNoteRef = useRef(selectedNote);
  selectedNoteRef.current = selectedNote;

  const editorNoteKey = selectedNote?.id ?? "new";
  const editorInitialHtml = selectedNote?.content ?? "";

  useEffect(() => {
    dispatch(getNotes(sessionUser.id));
    dispatch(getNotebooks(sessionUser.id));
  }, [dispatch, sessionUser.id]);

  useEffect(() => {
    return () => {
      if (navLeaveTimerRef.current) {
        clearTimeout(navLeaveTimerRef.current);
      }
    };
  }, []);

  const clearNavLeaveTimer = () => {
    if (navLeaveTimerRef.current) {
      clearTimeout(navLeaveTimerRef.current);
      navLeaveTimerRef.current = null;
    }
  };

  const handleNavDockEnter = () => {
    clearNavLeaveTimer();
    setNavHovered(true);
  };

  const handleNavDockLeave = () => {
    if (navPinned) return;
    clearNavLeaveTimer();
    navLeaveTimerRef.current = setTimeout(() => {
      setNavHovered(false);
      navLeaveTimerRef.current = null;
    }, 220);
  };

  const handleHitStripClick = e => {
    e.stopPropagation();
    if (navPinned) {
      setNavPinned(false);
      setNavHovered(false);
      return;
    }
    setNavHovered(h => !h);
  };

  const navExpanded = navPinned || navHovered;

  useEffect(() => {
    skipNextAutosaveRef.current = true;
    if (selectedNote) {
      const t = selectedNote.title || "";
      const c = selectedNote.content || "";
      const nb = selectedNote.notebookId ?? null;
      setNoteTitle(t);
      setNoteContent(c);
      setNoteNotebookId(nb);
      lastSavedRef.current = {
        id: selectedNote.id,
        title: t,
        content: c,
        notebookId: nb,
      };
    } else {
      setNoteTitle("");
      setNoteContent("");
      lastSavedRef.current = { id: null, title: "", content: "", notebookId: null };
    }
  }, [selectedNote]);

  const performSave = useCallback(async () => {
    const bodyText = plainFromHtml(noteContent);
    if (!noteTitle.trim() && !bodyText) return;

    const notebookId = noteNotebookId;
    const sn = selectedNoteRef.current;
    setSaveStatus("saving");

    try {
      if (!sn) {
        const note = await dispatch(
          createNote({
            userId: sessionUser.id,
            notebookId,
            content: noteContent,
            title: noteTitle,
          })
        );
        if (note) {
          await dispatch(setSelectedNote(note));
          lastSavedRef.current = {
            id: note.id,
            title: noteTitle,
            content: noteContent,
            notebookId,
          };
          setSaveStatus("saved");
        } else {
          setSaveStatus("error");
        }
        return;
      }

      const ok = await dispatch(
        editNote({
          id: sn.id,
          notebookId,
          content: noteContent,
          title: noteTitle,
        })
      );
      if (ok) {
        dispatch(updateSelectedNoteContent(noteContent));
        dispatch(updateSelectedNoteTitle(noteTitle));
        dispatch(updateSelectedNoteNotebookId(notebookId));
        lastSavedRef.current = {
          id: sn.id,
          title: noteTitle,
          content: noteContent,
          notebookId,
        };
        setSaveStatus("saved");
      } else {
        setSaveStatus("error");
      }
    } catch {
      setSaveStatus("error");
    }
  }, [dispatch, noteContent, noteTitle, noteNotebookId, sessionUser.id]);

  useEffect(() => {
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }

    const saved = lastSavedRef.current;
    const sid = selectedNote?.id ?? null;
    if (
      saved.title === noteTitle &&
      saved.content === noteContent &&
      saved.id === sid &&
      saved.notebookId === noteNotebookId
    ) {
      return;
    }

    if (!noteTitle.trim() && !plainFromHtml(noteContent)) {
      return;
    }

    const t = setTimeout(() => {
      performSave();
    }, 950);
    return () => clearTimeout(t);
  }, [noteTitle, noteContent, selectedNote?.id, noteNotebookId, performSave]);

  useEffect(() => {
    if (saveStatus !== "saved") return;
    const timer = setTimeout(() => setSaveStatus("idle"), 2200);
    return () => clearTimeout(timer);
  }, [saveStatus]);

  const handleSaveNow = e => {
    e?.preventDefault?.();
    performSave();
  };

  const handleDelete = e => {
    e.preventDefault();
    if (!selectedNote?.id) return;
    dispatch(deleteNote(selectedNote.id));
    dispatch(setSelectedNote(null));
    setNoteContent("");
    setNoteTitle("");
    lastSavedRef.current = { id: null, title: "", content: "" };
    setAppPhase("notes");
  };

  const openNotebook = useCallback(
    nb => {
      dispatch(setSelectedNotebook(nb));
      setAppPhase("notes");
    },
    [dispatch]
  );

  const openNoteInEditor = useCallback(
    note => {
      dispatch(setSelectedNote(note));
      setAppPhase("editor");
    },
    [dispatch]
  );

  const openNoteFromPicker = useCallback(
    (note, ctx) => {
      if (ctx?.type === "allNotes") {
        dispatch(setSelectedNotebook(ALL_NOTES));
      } else if (ctx?.type === "noNotebook") {
        dispatch(setSelectedNotebook(NO_NOTEBOOK));
      } else if (ctx?.type === "notebook" && ctx.notebook) {
        dispatch(setSelectedNotebook(ctx.notebook));
      }
      dispatch(setSelectedNote(note));
      setAppPhase("editor");
    },
    [dispatch]
  );

  const createNewNote = useCallback(collection => {
    const targetCollection = collection || ALL_NOTES;
    const notebookId = notebookIdForCollection(targetCollection);
    dispatch(setSelectedNotebook(targetCollection));
    dispatch(setSelectedNote(null));
    setNoteContent("");
    setNoteTitle("");
    setNoteNotebookId(notebookId);
    lastSavedRef.current = {
      id: null,
      title: "",
      content: "",
      notebookId,
    };
    setSaveStatus("idle");
    setAppPhase("editor");
  }, [dispatch]);

  const createNotebookFromPicker = useCallback(
    async notebookName => {
      const name = String(notebookName || "").trim();
      if (!name) {
        return { ok: false, error: "Notebook name is required." };
      }

      const created = await dispatch(
        createNotebook({
          userId: sessionUser.id,
          name,
        })
      );

      if (!created) {
        return { ok: false, error: "Could not create notebook." };
      }

      await dispatch(getNotebooks(sessionUser.id));
      setAppPhase("notebooks");
      return { ok: true };
    },
    [dispatch, sessionUser.id]
  );

  const handleSearchSelectNote = useCallback(() => {
    setAppPhase("editor");
  }, []);

  const handleSearchSelectNotebook = useCallback(
    notebook => {
      dispatch(setSelectedNotebook(notebook));
      dispatch(setSelectedNote(null));
      setAppPhase("notes");
    },
    [dispatch]
  );

  const handleSidebarNotebookNavigate = useCallback(() => {
    setAppPhase("notes");
  }, []);

  const handleSidebarOpenNotebookPicker = useCallback(() => {
    setAppPhase("notebooks");
  }, []);

  const handleSidebarOpenSuggestedNote = useCallback(() => {
    setAppPhase("editor");
  }, []);

  const saveStatusLabel =
    saveStatus === "saving"
      ? "Saving…"
      : saveStatus === "saved"
      ? "Saved"
      : saveStatus === "error"
      ? "Could not save"
      : "Auto-save on";

  const containerClass =
    appPhase === "editor"
      ? "mainPageContainer mainPageContainer--editor"
      : "mainPageContainer mainPageContainer--browse";

  return (
    <div className="mainPageViewRoot">
      <div
        className={`sideNavDock${navExpanded ? " is-expanded" : ""}${
          navPinned ? " is-pinned" : ""
        }`}
      >
        <div
          className="sideNavDockInner"
          onMouseEnter={handleNavDockEnter}
          onMouseLeave={handleNavDockLeave}
        >
          <button
            type="button"
            className="sideNavHitStrip"
            aria-label={
              navPinned
                ? "Unpin and hide navigation"
                : navExpanded
                ? "Hide navigation"
                : "Open navigation"
            }
            aria-expanded={navExpanded}
            title="Hover, tap, or pin to keep navigation open"
            onClick={handleHitStripClick}
          />
          <aside className="sideNavFlyout" aria-label="App navigation">
            <div className="sideNavFlyoutHeader">
              <button
                type="button"
                className={`sideNavPinBtn${navPinned ? " is-active" : ""}`}
                onClick={() => {
                  if (navPinned) {
                    clearNavLeaveTimer();
                    setNavPinned(false);
                    setNavHovered(false);
                    return;
                  }
                  setNavPinned(true);
                  setNavHovered(true);
                }}
                aria-pressed={navPinned}
                title={navPinned ? "Unpin sidebar" : "Pin sidebar open"}
              >
                <i className="fas fa-thumbtack" aria-hidden="true" />
              </button>
            </div>
            <SideNav
              sessionUser={sessionUser}
              notes={notes}
              notebooks={notebooks}
              selectedNote={selectedNote}
              selectedNotebook={selectedNotebook}
              searchInput={searchInput}
              setSearchInput={setSearchInput}
              onSearchSelectNote={handleSearchSelectNote}
              onSearchSelectNotebook={handleSearchSelectNotebook}
              onNotebookNavigate={handleSidebarNotebookNavigate}
              onOpenNotebookPicker={handleSidebarOpenNotebookPicker}
              onOpenNoteNavigate={handleSidebarOpenSuggestedNote}
            />
          </aside>
        </div>
      </div>

      <div id="mainPageContainer" className={containerClass}>
        <div className="mainWorkspace">
        {appPhase === "notebooks" && (
          <NotebookPickerPanel
            key={sessionUser.id}
            userId={sessionUser.id}
            notebooks={notebooks}
            notes={notes}
            onOpenNotebook={openNotebook}
            onOpenNote={openNoteFromPicker}
            onCreateNote={createNewNote}
            onCreateNotebook={createNotebookFromPicker}
          />
        )}

        {appPhase === "notes" && (
          <NotesListPanel
            selectedNotebook={selectedNotebook}
            notes={notes}
            selectedNoteId={selectedNote?.id}
            onBack={() => setAppPhase("notebooks")}
            onSelectNote={openNoteInEditor}
            onCreateNote={createNewNote}
            onNotebookMenu={() => setOpen(true)}
          />
        )}

        {appPhase === "editor" && (
          <div className="mainNoteArea mainNoteArea--editorFocus">
            <div id="noteContainer" className="noteContainer--fill">
              <div className="editorFocusTop">
                <button
                  type="button"
                  className="browseBackBtn browseBackBtn--light"
                  onClick={() => setAppPhase("notes")}
                  aria-label="Back to notes list"
                >
                  ← Notes
                </button>
                <span className="editorFocusNotebookLabel">
                  {collectionLabel(selectedNotebook)}
                </span>
              </div>

              <div className="noteTitleRow">
                <input
                  id="title"
                  placeholder="Write a title for your note here"
                  value={noteTitle}
                  onChange={e => setNoteTitle(e.target.value)}
                  spellCheck
                  autoCorrect="on"
                  autoCapitalize="sentences"
                  lang="en-US"
                />
                <span
                  className={`saveStatusPill saveStatusPill--${saveStatus}`}
                  role="status"
                  aria-live="polite"
                >
                  {saveStatusLabel}
                </span>
              </div>
              <p id="date" className="noteMetaLine">
                {selectedNote ? prettyDateMaker(selectedNote?.createdAt) : null}
              </p>

              <div className="noteEditorShell">
                <NoteEditor
                  key={editorNoteKey}
                  initialHtml={editorInitialHtml}
                  onChange={setNoteContent}
                  placeholder="What is on your mind?"
                />
              </div>

              <p id="date" className="noteMetaLine noteMetaLine--footer">
                Last updated:{" "}
                {selectedNote
                  ? findUpdate(selectedNote?.id, notes)
                  : "—"}{" "}
                (local time)
              </p>
              <div id="bottomMain">
                <div id="buttons">
                  <button
                    type="button"
                    id="deleteNoteButton"
                    className="uiButton uiButtonDanger"
                    onClick={handleDelete}
                    disabled={!selectedNote}
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    id="saveNoteButton"
                    className="uiButton uiButtonGhost"
                    onClick={handleSaveNow}
                  >
                    Save now
                  </button>
                </div>
                <div className="noteNotebookPickerWrap">
                  <NoteNotebookPicker
                    notebooks={notebooks}
                    value={noteNotebookId}
                    onChange={setNoteNotebookId}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
      <NotebookModal
        sessionUser={sessionUser}
        open={open}
        setOpen={setOpen}
        error={error}
        selectedNotebook={selectedNotebook}
      />
    </div>
  );
}

export default MainPage;
