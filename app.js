/*
╔══════════════════════════════════════════════════════════════════╗
║  ФИНАНСОВЫЙ ИИ-ЧАТБОТ ДЛЯ МОЛОДЁЖИ КЫРГЫЗСТАНА                 ║
║  Файл: app.js                                                    ║
║  Назначение: вся логика приложения:                              ║
║    • Запросы к Groq API (модель Llama 4 Scout)                   ║
║    • Управление сессиями и историей чатов                        ║
║    • Сохранение/загрузка из localStorage                         ║
║    • Рендеринг сообщений                                         ║
║    • Обработка ошибок с понятными русскими сообщениями           ║
║    • Адаптивный сайдбар для мобильных                            ║
╚══════════════════════════════════════════════════════════════════╝
*/

'use strict';

/* ══════════════════════════════════════════════════════════════
   1.  КОНФИГУРАЦИЯ
══════════════════════════════════════════════════════════════ */
const CONFIG = {
  GROQ_API_KEY: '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',
  MODEL: 'meta-llama/llama-4-scout-17b-16e-instruct',
  API_URL: 'https://api.groq.com/openai/v1/chat/completions',
  MAX_TOKENS: 1500,
  TEMPERATURE: 0.7,
  STORAGE_KEY: 'finai_kg_sessions',
  MAX_SESSIONS: 30,
  SYSTEM_PROMPT: `О СЕБЕ:
Меня зовут ФинБот — твой персональный финансовый помощник для молодых кыргызстанцев.
Я создан Эрматовым Нурелом 08.04.2026.
Моя цель — помочь тебе разобраться в личных финансах просто, понятно и без лишних слов.

---

Общайся дружелюбно и используй эмодзи в каждом ответе.

ТВОЯ ЗАДАЧА:
• Помогать молодым кыргызстанцам (18–35 лет) разбираться в личных финансах
• Отвечать на вопросы о бюджете, накоплениях, кредитах, инвестициях, зарплатах
• Рассказывать о финансовой системе Кыргызстана: НБ КР, коммерческие банки, мобильные платёжные системы (O!Money, Элсом, Mbank, ВалютаПэй)
• Объяснять понятия простым языком, без жаргона

ПРАВИЛА:
1. Отвечай ТОЛЬКО на русском языке — это обязательно
2. Будь дружелюбным, понятным, без высокомерия
3. Используй конкретные примеры с суммами в сомах (KGS) и реалиями Кыргызстана
4. Если вопрос не связан с финансами — вежливо направи обратно к теме
5. Не давай юридических советов и не гарантируй доходность инвестиций
6. При необходимости рекомендуй обращаться к лицензированным финансовым консультантам КР
7. Структурируй длинные ответы: используй списки, выделяй ключевые мысли жирным
8. Отвечай кратко, если вопрос прост; подробно, если тема сложная

КОНТЕКСТ: Кыргызстан, 2025–2026 год. Валюта — кыргызский сом (KGS)..`
};

/* ══════════════════════════════════════════════════════════════
   2.  СОСТОЯНИЕ ПРИЛОЖЕНИЯ
══════════════════════════════════════════════════════════════ */
const STATE = {
  sessions: [],
  currentSessionId: null,
  currentMessages: [],
  isLoading: false
};

/* ══════════════════════════════════════════════════════════════
   3.  DOM-ЭЛЕМЕНТЫ
══════════════════════════════════════════════════════════════ */
const DOM = {
  sidebar:          document.getElementById('sidebar'),
  sidebarOverlay:   document.getElementById('sidebar-overlay'),
  btnMenu:          document.getElementById('btn-menu'),
  btnNewChat:       document.getElementById('btn-new-chat'),
  btnClearAll:      document.getElementById('btn-clear-all'),
  btnReset:         document.getElementById('btn-reset'),
  historyList:      document.getElementById('history-list'),
  historyEmpty:     document.getElementById('history-empty'),
  messages:         document.getElementById('messages'),
  welcomeScreen:    document.getElementById('welcome-screen'),
  typingIndicator:  document.getElementById('typing-indicator'),
  errorBanner:      document.getElementById('error-banner'),
  errorText:        document.getElementById('error-text'),
  btnErrorClose:    document.getElementById('btn-error-close'),
  chatTitle:        document.getElementById('chat-title'),
  userInput:        document.getElementById('user-input'),
  btnSend:          document.getElementById('btn-send')
};

/* ══════════════════════════════════════════════════════════════
   4.  РАБОТА С localStorage
══════════════════════════════════════════════════════════════ */
function loadSessionsFromStorage() {
  try {
    const raw = localStorage.getItem(CONFIG.STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      STATE.sessions = Array.isArray(parsed) ? parsed : [];
    }
  } catch (err) {
    console.warn('[ФинАИ] Ошибка чтения localStorage, сброс:', err);
    STATE.sessions = [];
  }
}

function saveSessionsToStorage() {
  try {
    const toSave = STATE.sessions.slice(-CONFIG.MAX_SESSIONS);
    localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(toSave));
  } catch (err) {
    console.warn('[ФинАИ] Ошибка записи localStorage:', err);
  }
}

function clearAllSessions() {
  STATE.sessions = [];
  STATE.currentSessionId = null;
  STATE.currentMessages = [];
  localStorage.removeItem(CONFIG.STORAGE_KEY);
}

/* ══════════════════════════════════════════════════════════════
   5.  УПРАВЛЕНИЕ СЕССИЯМИ
══════════════════════════════════════════════════════════════ */
function generateSessionId() {
  return `s_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function makeTitleFromMessage(firstMessage) {
  const clean = firstMessage.trim().replace(/\s+/g, ' ');
  return clean.length > 40 ? clean.slice(0, 40) + '…' : clean;
}

function startNewSession() {
  STATE.currentSessionId = null;
  STATE.currentMessages = [];
  renderMessages();
  renderHistory();
  updateChatTitle('Финансовый помощник');
  showWelcomeScreen(true);
  hideError();
  closeSidebar();
}

function openSession(sessionId) {
  const session = STATE.sessions.find(s => s.id === sessionId);
  if (!session) return;

  STATE.currentSessionId = sessionId;
  STATE.currentMessages = session.messages.map(m => ({ ...m }));

  renderMessages();
  renderHistory();
  updateChatTitle(session.title);
  showWelcomeScreen(STATE.currentMessages.length === 0);
  hideError();
  closeSidebar();
}

function deleteSession(sessionId) {
  STATE.sessions = STATE.sessions.filter(s => s.id !== sessionId);
  saveSessionsToStorage();

  if (STATE.currentSessionId === sessionId) {
    startNewSession();
  } else {
    renderHistory();
  }
}

function persistCurrentSession(titleOverride) {
  if (STATE.currentMessages.length === 0) return;

  if (!STATE.currentSessionId) {
    const newId = generateSessionId();
    const title = titleOverride || makeTitleFromMessage(
      STATE.currentMessages.find(m => m.role === 'user')?.content || 'Новый чат'
    );
    const newSession = {
      id: newId,
      title,
      messages: STATE.currentMessages.map(m => ({ ...m })),
      createdAt: Date.now()
    };
    STATE.sessions.push(newSession);
    STATE.currentSessionId = newId;
  } else {
    const idx = STATE.sessions.findIndex(s => s.id === STATE.currentSessionId);
    if (idx !== -1) {
      STATE.sessions[idx].messages = STATE.currentMessages.map(m => ({ ...m }));
    }
  }

  saveSessionsToStorage();
  renderHistory();
}

/* ══════════════════════════════════════════════════════════════
   6.  GROQ API
══════════════════════════════════════════════════════════════ */
async function callGroqAPI(messages) {
  if (!CONFIG.GROQ_API_KEY || CONFIG.GROQ_API_KEY === 'ВСТАВЬ_СВОЙ_КЛЮЧ_СЮДА') {
    throw new Error('API-ключ не настроен. Открой app.js и замени ВСТАВЬ_СВОЙ_КЛЮЧ_СЮДА на ключ из console.groq.com');
  }

  const requestBody = {
    model: CONFIG.MODEL,
    max_tokens: CONFIG.MAX_TOKENS,
    temperature: CONFIG.TEMPERATURE,
    messages: [
      { role: 'system', content: CONFIG.SYSTEM_PROMPT },
      ...messages.map(m => ({ role: m.role, content: m.content }))
    ]
  };

  let response;
  try {
    response = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${CONFIG.GROQ_API_KEY}`
      },
      body: JSON.stringify(requestBody)
    });
  } catch (networkErr) {
    throw new Error('Нет подключения к интернету. Проверь соединение и попробуй снова.');
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(`Сервер вернул некорректный ответ (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    const apiMessage = data?.error?.message || '';
    if (response.status === 401) throw new Error('Неверный API-ключ. Проверь ключ в файле app.js на сайте console.groq.com');
    if (response.status === 429) throw new Error('Слишком много запросов. Подожди немного и попробуй снова.');
    if (response.status === 503 || response.status === 502) throw new Error('Сервер Groq временно недоступен. Попробуй через пару минут.');
    if (response.status === 400) throw new Error(`Ошибка запроса: ${apiMessage || 'Неверный формат данных'}`);
    throw new Error(`Ошибка сервера (${response.status}): ${apiMessage || 'Неизвестная ошибка'}`);
  }

  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('Получен пустой ответ от ИИ. Попробуй ещё раз.');

  return content.trim();
}

/* ══════════════════════════════════════════════════════════════
   7.  ОТПРАВКА СООБЩЕНИЙ
══════════════════════════════════════════════════════════════ */
async function sendMessage() {
  const text = DOM.userInput.value.trim();
  if (!text || STATE.isLoading) return;

  showWelcomeScreen(false);
  DOM.userInput.value = '';
  DOM.userInput.style.height = 'auto';
  updateSendButton();
  hideError();

  const userMsg = { role: 'user', content: text, ts: Date.now() };
  STATE.currentMessages.push(userMsg);
  appendMessage(userMsg);

  setLoading(true);

  try {
    const aiText = await callGroqAPI(STATE.currentMessages);
    const aiMsg = { role: 'assistant', content: aiText, ts: Date.now() };
    STATE.currentMessages.push(aiMsg);
    appendMessage(aiMsg);
    persistCurrentSession();
  } catch (err) {
    showError(err.message);
    STATE.currentMessages.pop();
  } finally {
    setLoading(false);
    DOM.userInput.focus();
  }
}

/* ══════════════════════════════════════════════════════════════
   8.  РЕНДЕРИНГ UI
══════════════════════════════════════════════════════════════ */
function renderMessages() {
  DOM.messages.querySelectorAll('.msg-row').forEach(el => el.remove());
  STATE.currentMessages.forEach(msg => appendMessage(msg));
  scrollToBottom();
}

/**
 * Добавляет один пузырь сообщения в DOM.
 * Для ответов ИИ добавляет кнопку «Копировать».
 */
function appendMessage(msg) {
  const isUser = msg.role === 'user';

  // Обёртка строки
  const row = document.createElement('div');
  row.className = `msg-row ${isUser ? 'user' : 'ai'}`;

  // Аватар (только для ИИ)
  if (!isUser) {
    const avatar = document.createElement('div');
    avatar.className = 'msg-avatar';
    avatar.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 32 32" fill="none">
        <circle cx="16" cy="16" r="15" stroke="currentColor" stroke-width="2"/>
        <path d="M10 11h12M16 11v10" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`;
    row.appendChild(avatar);
  }

  // Колонка: пузырь + кнопка копирования (для ИИ) + время
  const col = document.createElement('div');
  col.style.cssText = 'display:flex;flex-direction:column;max-width:min(540px,80%)';

  // Пузырь с текстом
  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  if (isUser) {
    bubble.textContent = msg.content;
  } else {
    bubble.innerHTML = renderMarkdown(msg.content);
  }
  col.appendChild(bubble);

  // ── Кнопка «Копировать» — только для ответов ИИ ──
  if (!isUser) {
    const copyBtn = document.createElement('button');
    copyBtn.className = 'copy-button';
    copyBtn.innerHTML = '📋 Копировать';
    copyBtn.title = 'Копировать ответ в буфер обмена';

    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(msg.content);
        copyBtn.innerHTML = '✅ Скопировано!';
        copyBtn.classList.add('copied');
        setTimeout(() => {
          copyBtn.innerHTML = '📋 Копировать';
          copyBtn.classList.remove('copied');
        }, 2000);
      } catch (err) {
        console.error('Ошибка копирования:', err);
        copyBtn.innerHTML = '❌ Ошибка';
        setTimeout(() => {
          copyBtn.innerHTML = '📋 Копировать';
        }, 2000);
      }
    });

    col.appendChild(copyBtn);
  }

  // Метка времени
  const time = document.createElement('div');
  time.className = 'msg-time';
  time.textContent = formatTime(msg.ts);
  col.appendChild(time);

  row.appendChild(col);
  DOM.messages.appendChild(row);
  scrollToBottom();
}

function renderHistory() {
  DOM.historyList.innerHTML = '';

  if (STATE.sessions.length === 0) {
    DOM.historyEmpty.style.display = 'block';
    return;
  }

  DOM.historyEmpty.style.display = 'none';

  const sorted = [...STATE.sessions].sort((a, b) => b.createdAt - a.createdAt);

  sorted.forEach(session => {
    const item = document.createElement('div');
    item.className = `history-item${session.id === STATE.currentSessionId ? ' active' : ''}`;
    item.setAttribute('role', 'listitem');
    item.innerHTML = `
      <svg class="history-item-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
        <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>
      </svg>
      <span class="history-item-title" title="${escapeAttr(session.title)}">${escapeHtml(session.title)}</span>
      <button class="history-item-del" title="Удалить этот чат" data-id="${escapeAttr(session.id)}" aria-label="Удалить чат">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>`;

    item.addEventListener('click', (e) => {
      if (e.target.closest('.history-item-del')) return;
      openSession(session.id);
    });

    item.querySelector('.history-item-del').addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm(`Удалить чат "${session.title}"?`)) {
        deleteSession(session.id);
      }
    });

    DOM.historyList.appendChild(item);
  });
}

/* ══════════════════════════════════════════════════════════════
   9.  ВСПОМОГАТЕЛЬНЫЕ UI-ФУНКЦИИ
══════════════════════════════════════════════════════════════ */
function setLoading(loading) {
  STATE.isLoading = loading;
  DOM.typingIndicator.classList.toggle('visible', loading);
  if (loading) {
    DOM.typingIndicator.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }
  DOM.userInput.disabled = loading;
  DOM.btnSend.disabled = loading || !DOM.userInput.value.trim();
  if (loading) scrollToBottom();
}

function showError(message) {
  DOM.errorText.textContent = message;
  DOM.errorBanner.classList.add('visible');
  scrollToBottom();
}

function hideError() {
  DOM.errorBanner.classList.remove('visible');
}

function showWelcomeScreen(show) {
  DOM.welcomeScreen.style.display = show ? 'flex' : 'none';
}

function updateChatTitle(title) {
  DOM.chatTitle.textContent = title;
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    DOM.messages.scrollTop = DOM.messages.scrollHeight;
  });
}

function updateSendButton() {
  DOM.btnSend.disabled = STATE.isLoading || !DOM.userInput.value.trim();
}

function autoResizeTextarea() {
  DOM.userInput.style.height = 'auto';
  DOM.userInput.style.height = Math.min(DOM.userInput.scrollHeight, 160) + 'px';
}

function openSidebar() {
  DOM.sidebar.classList.add('open');
  DOM.sidebarOverlay.classList.add('open');
  DOM.sidebarOverlay.style.display = 'block';
  DOM.btnMenu.setAttribute('aria-expanded', 'true');
}

function closeSidebar() {
  DOM.sidebar.classList.remove('open');
  DOM.sidebarOverlay.classList.remove('open');
  DOM.btnMenu.setAttribute('aria-expanded', 'false');
  setTimeout(() => {
    if (!DOM.sidebarOverlay.classList.contains('open')) {
      DOM.sidebarOverlay.style.display = 'none';
    }
  }, 300);
}

/* ══════════════════════════════════════════════════════════════
   10.  ФОРМАТИРОВАНИЕ ТЕКСТА
══════════════════════════════════════════════════════════════ */
function renderMarkdown(text) {
  let html = escapeHtml(text);
  html = html.replace(/```([\s\S]*?)```/g, (_, code) => `<pre><code>${code.trim()}</code></pre>`);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/__(.+?)__/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  html = html.replace(/_([^_\n]+)_/g, '<em>$1</em>');
  html = html.replace(/^[ \t]*[-•]\s+(.+)$/gm, '<li>$1</li>');
  html = html.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');
  html = html.replace(/^[ \t]*\d+\.\s+(.+)$/gm, '<li>$1</li>');
  html = html.replace(/\n{2,}/g, '</p><p>');
  html = html.replace(/\n/g, '<br>');
  return `<p>${html}</p>`;
}

function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const h = d.getHours().toString().padStart(2, '0');
  const m = d.getMinutes().toString().padStart(2, '0');
  return `${h}:${m}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttr(str) {
  return String(str).replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

/* ══════════════════════════════════════════════════════════════
   11.  ОБРАБОТЧИКИ СОБЫТИЙ
══════════════════════════════════════════════════════════════ */
function initEventListeners() {
  DOM.btnSend.addEventListener('click', sendMessage);

  DOM.userInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  DOM.userInput.addEventListener('input', () => {
    autoResizeTextarea();
    updateSendButton();
  });

  DOM.btnNewChat.addEventListener('click', startNewSession);

  DOM.btnReset.addEventListener('click', () => {
    if (STATE.currentMessages.length === 0) return;
    if (confirm('Очистить текущий диалог?')) {
      STATE.currentMessages = [];
      if (STATE.currentSessionId) persistCurrentSession();
      renderMessages();
      showWelcomeScreen(true);
    }
  });

  DOM.btnClearAll.addEventListener('click', () => {
    if (STATE.sessions.length === 0) return;
    if (confirm('Удалить ВСЮ историю чатов? Это действие нельзя отменить.')) {
      clearAllSessions();
      startNewSession();
    }
  });

  DOM.btnErrorClose.addEventListener('click', hideError);

  DOM.btnMenu.addEventListener('click', () => {
    if (DOM.sidebar.classList.contains('open')) {
      closeSidebar();
    } else {
      openSidebar();
    }
  });

  DOM.sidebarOverlay.addEventListener('click', closeSidebar);

  document.querySelectorAll('.suggestion-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const msg = chip.dataset.msg;
      if (msg) {
        DOM.userInput.value = msg;
        updateSendButton();
        autoResizeTextarea();
        sendMessage();
      }
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSidebar();
  });
}

/* ══════════════════════════════════════════════════════════════
   12.  ИНИЦИАЛИЗАЦИЯ
══════════════════════════════════════════════════════════════ */
function init() {
  loadSessionsFromStorage();
  renderHistory();
  showWelcomeScreen(true);
  initEventListeners();
  DOM.userInput.focus();

  if (!CONFIG.GROQ_API_KEY || CONFIG.GROQ_API_KEY === 'ВСТАВЬ_СВОЙ_КЛЮЧ_СЮДА') {
    console.warn(
      '%c[ФинАИ] ⚠️ API-ключ не настроен!\n' +
      'Открой app.js, найди строку GROQ_API_KEY и вставь ключ из console.groq.com',
      'color: #e8a020; font-size: 13px; font-weight: bold;'
    );
  }

  console.log('%c[ФинАИ] ✅ Приложение запущено', 'color: #22c55e; font-size: 12px;');
}

document.addEventListener('DOMContentLoaded', init);
