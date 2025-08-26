// app.js - full code for Meal Explorer

// Basic utilities: debounce & throttle
function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function throttle(fn, ms) {
  let last = 0;
  return (...args) => {
    const now = Date.now();
    if (now - last > ms) {
      last = now;
      fn(...args);
    }
  };
}

// API endpoints
const API = {
  search: (q) => `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`,
  categories: `https://www.themealdb.com/api/json/v1/1/list.php?c=list`,
  filterByCategory: (c) => `https://www.themealdb.com/api/json/v1/1/filter.php?c=${encodeURIComponent(c)}`,
  lookup: (id) => `https://www.themealdb.com/api/json/v1/1/lookup.php?i=${id}`,
};

// DOM elements
const searchInput = document.getElementById('search');
const suggestionsEl = document.getElementById('suggestions');
const resultsEl = document.getElementById('results');
const categoryEl = document.getElementById('category');
const sortEl = document.getElementById('sort');
const pagerEl = document.getElementById('pager');
const summaryEl = document.getElementById('summary');
const loader = document.getElementById('loader');

// App state
let state = {
  allMeals: [],        // full set from last fetch (may be minimal objects)
  filteredMeals: [],   // after applying category/search/sort
  page: 1,
  pageSize: 9,
};

// Show/hide loader
function showLoader(show = true) {
  loader.style.display = show ? 'flex' : 'none';
}

// Load categories into dropdown
async function loadCategories() {
  try {
    const res = await fetch(API.categories);
    const json = await res.json();
    if (json.meals) {
      json.meals.forEach((c) => {
        const opt = document.createElement('option');
        opt.value = c.strCategory;
        opt.textContent = c.strCategory;
        categoryEl.appendChild(opt);
      });
    }
  } catch (err) {
    console.error('Failed to load categories', err);
  }
}

// Fetch meals (search, by category, or initial letters)
async function fetchMeals({ q = null, category = null } = {}) {
  showLoader(true);
  try {
    let items = [];
    if (q) {
      const r = await fetch(API.search(q));
      const j = await r.json();
      if (j.meals) items = j.meals;
    } else if (category && category !== 'all') {
      const r = await fetch(API.filterByCategory(category));
      const j = await r.json();
      if (j.meals) items = j.meals;
    } else {
      // initial load: fetch some letters to populate
      items = await fetchByLetters(['a', 'b', 'c']);
    }

    // Normalize items to a minimal common shape
    state.allMeals = items.map((it) => ({
      id: it.idMeal,
      name: it.strMeal,
      thumb: it.strMealThumb,
      category: it.strCategory || category || 'Unknown',
    }));

    applyFilters();
  } catch (err) {
    console.error('fetchMeals error', err);
  } finally {
    showLoader(false);
  }
}

// Helper to gather meals by starting letters (used on initial load)
async function fetchByLetters(letters) {
  const out = [];
  for (const l of letters) {
    try {
      const r = await fetch(API.search(l));
      const j = await r.json();
      if (j.meals) out.push(...j.meals);
    } catch (e) {
      // ignore single-letter fetch errors
    }
    if (out.length > 30) break;
  }
  return out;
}

// Apply category, search, and sort to allMeals -> filteredMeals, then render
function applyFilters() {
  const q = searchInput.value.trim().toLowerCase();
  const cat = categoryEl.value;
  let arr = state.allMeals.slice();

  if (cat && cat !== 'all') {
    arr = arr.filter((m) => (m.category || '').toLowerCase() === cat.toLowerCase());
  }
  if (q) {
    arr = arr.filter((m) => (m.name || '').toLowerCase().includes(q));
  }

  const sort = sortEl.value;
  if (sort === 'name-asc') arr.sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === 'name-desc') arr.sort((a, b) => b.name.localeCompare(a.name));

  state.filteredMeals = arr;
  state.page = 1;
  render();
}

// Render grid + pager + summary
function render() {
  const arr = state.filteredMeals;
  const total = arr.length;
  const per = state.pageSize;
  const pages = Math.max(1, Math.ceil(total / per));
  if (state.page > pages) state.page = pages;

  const start = (state.page - 1) * per;
  const pageItems = arr.slice(start, start + per);

  resultsEl.innerHTML = '';
  if (pageItems.length === 0) {
    resultsEl.innerHTML = '<div style="grid-column:1/-1;padding:40px;text-align:center;color:var(--muted)">No meals found</div>';
  } else {
    for (const m of pageItems) {
      const c = document.createElement('article');
      c.className = 'card';
      c.innerHTML = `
        <img class="thumb" src="${m.thumb}" alt="${escapeHtml(m.name)}">
        <div class="meta">
          <h3>${escapeHtml(m.name)}</h3>
          <p>${escapeHtml(m.category || 'Unknown')}</p>
        </div>
      `;
      resultsEl.appendChild(c);
    }
  }

  // Pager
  pagerEl.innerHTML = '';
  const prev = document.createElement('button');
  prev.className = 'btn';
  prev.textContent = 'Prev';
  prev.disabled = state.page <= 1;
  prev.addEventListener('click', throttle(() => {
    if (state.page > 1) {
      state.page--;
      render();
    }
  }, 800));
  pagerEl.appendChild(prev);

  // Page numbers (show a sliding window of up to 5)
  const pageStart = Math.max(1, state.page - 2);
  const pageEnd = Math.min(pages, pageStart + 4);
  for (let p = pageStart; p <= pageEnd; p++) {
    const b = document.createElement('button');
    b.className = 'btn' + (p === state.page ? ' active' : '');
    b.textContent = p;
    b.addEventListener('click', throttle(() => {
      state.page = p;
      render();
    }, 800));
    pagerEl.appendChild(b);
  }

  const next = document.createElement('button');
  next.className = 'btn';
  next.textContent = 'Next';
  next.disabled = state.page >= pages;
  next.addEventListener('click', throttle(() => {
    if (state.page < pages) {
      state.page++;
      render();
    }
  }, 800));
  pagerEl.appendChild(next);

  // Summary text
  const showingFrom = total === 0 ? 0 : start + 1;
  const showingTo = Math.min(start + per, total);
  summaryEl.textContent = `Showing ${showingFrom} - ${showingTo} of ${total} meals`;
}

// Show suggestion dropdown under search input
const showSuggestions = (items) => {
  if (!items || items.length === 0) {
    suggestionsEl.style.display = 'none';
    return;
  }
  suggestionsEl.innerHTML = '';
  items.slice(0, 8).forEach((it) => {
    const d = document.createElement('div');
    d.className = 'suggestion';
    d.textContent = it.strMeal || it.name;
    d.addEventListener('click', () => {
      // If suggestion has an id, fetch full details
      if (it.idMeal) fetchFullMeal(it.idMeal);
      else if (it.id) fetchFullMeal(it.id);
      else {
        searchInput.value = d.textContent;
        applyFilters();
        suggestionsEl.style.display = 'none';
      }
    });
    suggestionsEl.appendChild(d);
  });
  suggestionsEl.style.display = 'block';
};

// Fetch a single meal by id and show it (replaces current list)
async function fetchFullMeal(id) {
  showLoader(true);
  try {
    const r = await fetch(API.lookup(id));
    const j = await r.json();
    if (j.meals && j.meals[0]) {
      const m = j.meals[0];
      state.allMeals = [{
        id: m.idMeal,
        name: m.strMeal,
        thumb: m.strMealThumb,
        category: m.strCategory,
      }];
      applyFilters();
    }
  } catch (e) {
    console.error('fetchFullMeal error', e);
  } finally {
    showLoader(false);
    suggestionsEl.style.display = 'none';
  }
}

// Debounced search handler: fetch suggestions + update list
const searchDebounced = debounce(async (value) => {
  const q = value.trim();
  if (q.length === 0) {
    suggestionsEl.style.display = 'none';
    applyFilters();
    return;
  }
  try {
    const r = await fetch(API.search(q));
    const j = await r.json();
    if (j.meals) {
      showSuggestions(j.meals);
      // Update local set too (so local filtering/sorting works)
      state.allMeals = j.meals.map((it) => ({
        id: it.idMeal,
        name: it.strMeal,
        thumb: it.strMealThumb,
        category: it.strCategory,
      }));
      applyFilters();
    } else {
      showSuggestions([]);
      state.allMeals = [];
      applyFilters();
    }
  } catch (e) {
    console.error('searchDebounced error', e);
  }
}, 500);

// Events
searchInput.addEventListener('input', (e) => {
  const v = e.target.value;
  searchDebounced(v);
});

// Close suggestions when clicking outside search area
document.addEventListener('click', (e) => {
  const wrap = document.querySelector('.search-wrap');
  if (!wrap.contains(e.target)) suggestionsEl.style.display = 'none';
});

// Category change -> fetch by category (fresh fetch)
categoryEl.addEventListener('change', async () => {
  const cat = categoryEl.value;
  if (cat === 'all') {
    await fetchMeals({});
  } else {
    await fetchMeals({ category: cat });
  }
});

// Sort change -> re-apply filters (client-side)
sortEl.addEventListener('change', () => {
  applyFilters();
});

// Init app
(async function init() {
  await loadCategories();
  await fetchMeals({});
})();

// Small helper to escape HTML in inserted text (prevent XSS)
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}
