import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Book } from '../shared';
import { maxBookDescriptionLength } from '../shared';
import { BookCoverPicker } from './BookCoverPicker';

export function BookForm({ onAdded }: { onAdded: (book: Book) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formVersion, setFormVersion] = useState(0);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  function close() {
    if (saving) return;
    dialog.current?.close();
    setOpen(false);
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const title = String(fields.get('title')).trim();
    if (!title) {
      setError('Введи назву книги.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const cover = fields.get('cover');
      const book = await window.api.addBook({
        title,
        author: String(fields.get('author')).trim(),
        total_pages: Number(fields.get('totalPages')),
        description: String(fields.get('description')).trim(),
        cover:
          cover instanceof File && cover.name
            ? new Uint8Array(await cover.arrayBuffer())
            : undefined,
      });
      form.reset();
      setFormVersion((version) => version + 1);
      onAdded(book);
      dialog.current?.close();
      setOpen(false);
    } catch {
      setError('Не вдалося зберегти книгу. Спробуй ще раз.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="primary-button mb-4 w-auto px-4 py-2 text-[14px]"
        onClick={() => setOpen(true)}
      >
        + Додати книгу
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="add-book-title"
        className="m-auto max-h-[85vh] w-[520px] max-w-[calc(100%_-_32px)] overflow-y-auto rounded-panel border border-border bg-surface p-5 text-ink backdrop:bg-black/40"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClose={() => setOpen(false)}
      >
        {open && (
          <form
            aria-labelledby="add-book-title"
            onSubmit={submit}
            onInput={() => setError('')}
          >
            <h2 id="add-book-title" className="mb-3 text-[17px] font-semibold">
              Додати книгу
            </h2>
            <fieldset disabled={saving} className="grid items-end gap-3">
              <label className="grid gap-1 text-[13px]">
                Назва
                <input name="title" required maxLength={300} />
              </label>
              <label className="grid gap-1 text-[13px]">
                Автор (необов’язково)
                <input name="author" maxLength={300} />
              </label>
              <label className="grid gap-1 text-[13px]">
                Сторінок
                <input
                  name="totalPages"
                  type="number"
                  min={1}
                  max={1000000}
                  step={1}
                  required
                />
              </label>
              <label className="grid gap-1 text-[13px]">
                Опис (необов’язково)
                <textarea
                  name="description"
                  rows={3}
                  maxLength={maxBookDescriptionLength}
                />
              </label>
              <BookCoverPicker key={formVersion} />
              <div className="flex flex-wrap gap-2">
                <button className="primary-button w-auto px-4 py-2">
                  {saving ? 'Зберігаємо…' : 'Зберегти книгу'}
                </button>
                <button
                  type="button"
                  className="rounded-control border border-border bg-canvas px-4 py-2 text-[13px]"
                  onClick={close}
                >
                  Скасувати
                </button>
              </div>
            </fieldset>
            {error && (
              <p role="alert" className="error mb-0 mt-3">
                {error}
              </p>
            )}
          </form>
        )}
      </dialog>
    </>
  );
}
