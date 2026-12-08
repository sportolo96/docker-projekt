const form = document.querySelector("#book-form");
const addButton = document.querySelector("#add-book");
const list = document.querySelector("#books");
const empty = document.querySelector("#empty");
const count = document.querySelector("#book-count");
const feedback = document.querySelector("#feedback");
const filters = document.querySelectorAll("[data-filter]");

let books = [];
let activeFilter = "all";
let loaded = false;

async function api(path, options) {
  const response = await fetch(path, options);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new Error(result?.error || "A szolgáltatás átmenetileg nem érhető el.");
  }
  return result;
}

function jsonRequest(method, data) {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  };
}

function showFeedback(message, error = false) {
  feedback.classList.toggle("error", error);
  feedback.textContent = message;
  feedback.hidden = !message;
}

function render() {
  if (!loaded) return;

  const visible = books.filter((book) =>
    activeFilter === "all" || book.finished === (activeFilter === "finished"),
  );
  count.textContent = books.length === 100 ? "A legutóbbi 100 könyv" : books.length + " könyv";
  empty.hidden = visible.length > 0;
  empty.textContent = books.length === 0
    ? "A polc még üres. Add hozzá az első könyvet!"
    : "Ebben a nézetben nincs könyv.";
  list.replaceChildren(...visible.map(createBookItem));
}

function createBookItem(book) {
  const item = document.createElement("li");
  item.className = "book";

  const details = document.createElement("div");
  const title = document.createElement("h3");
  const author = document.createElement("p");
  title.textContent = book.title;
  author.textContent = book.author;
  details.append(title, author);

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "toggle";
  toggle.textContent = book.finished ? "Elolvasva" : "Olvasásra vár";
  toggle.setAttribute("aria-pressed", String(book.finished));
  toggle.setAttribute("aria-label", book.title + " – olvasási állapot");
  toggle.addEventListener("click", async () => {
    toggle.disabled = true;
    showFeedback("");
    try {
      const saved = await api("/api/books/" + book.id, jsonRequest("PATCH", {
        finished: !book.finished,
      }));
      books = books.map((entry) => entry.id === saved.id ? saved : entry);
      render();
    } catch (error) {
      showFeedback(error.message, true);
    } finally {
      toggle.disabled = false;
    }
  });

  item.append(details, toggle);
  return item;
}

function selectFilter(selected) {
  activeFilter = selected;
  for (const filter of filters) {
    filter.setAttribute("aria-pressed", String(filter.dataset.filter === selected));
  }
}

for (const filter of filters) {
  filter.addEventListener("click", () => {
    selectFilter(filter.dataset.filter);
    render();
  });
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (addButton.disabled) return;

  addButton.disabled = true;
  showFeedback("");
  const data = new FormData(form);
  try {
    const saved = await api("/api/books", jsonRequest("POST", {
      title: data.get("title"),
      author: data.get("author"),
    }));
    books = [saved, ...books].slice(0, 100);
    selectFilter("all");
    form.reset();
    form.elements.title.focus();
    render();
    showFeedback("A könyv felkerült a polcra.");
  } catch (error) {
    showFeedback(error.message, true);
  } finally {
    addButton.disabled = false;
  }
});

async function loadBooks() {
  try {
    const result = await api("/api/books");
    books = result.books;
    loaded = true;
    addButton.disabled = false;
    render();
  } catch (error) {
    empty.hidden = true;
    showFeedback(error.message + " Töltsd újra az oldalt.", true);
  }
}

loadBooks();
