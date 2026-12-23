// ===== FoodKart Chatbot UI =====
(function () {
    const $ = (id) => document.getElementById(id);
  
    const fab = $("chatFab");
    const win = $("chatWindow");
    const closeBtn = $("closeChatBtn");
    const messagesEl = $("chatMessages");
    const input = $("chatInput");
    const sendBtn = $("chatSendBtn");
    const quickReplies = $("chatQuickReplies");
  
    if (!fab || !win) return;
  
    let isOpen = false;
  
    function toggleChat(open) {
      isOpen = open !== undefined ? open : !isOpen;
      win.classList.toggle("hidden", !isOpen);
      fab.classList.toggle("active", isOpen);
      if (isOpen) setTimeout(() => input.focus(), 200);
    }
  
    fab.addEventListener("click", () => toggleChat());
    closeBtn.addEventListener("click", () => toggleChat(false));
  
    function addMessage(text, who = "bot") {
      const div = document.createElement("div");
      div.className = `chat-msg ${who}`;
      // simple markdown-ish formatting
      div.innerHTML = text
        .replace(/\n/g, "<br/>")
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      messagesEl.appendChild(div);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }
  
    function showTyping() {
      const div = document.createElement("div");
      div.className = "chat-msg bot typing";
      div.id = "typingIndicator";
      div.innerHTML = '<span></span><span></span><span></span>';
      messagesEl.appendChild(div);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }
  
    function hideTyping() {
      const el = document.getElementById("typingIndicator");
      if (el) el.remove();
    }
  
    async function sendMessage(text) {
      text = (text || "").trim();
      if (!text) return;
  
      addMessage(text, "user");
      input.value = "";
      showTyping();
  
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text })
        });
        const data = await res.json();
        hideTyping();
        addMessage(data.reply || "Sorry, I couldn't understand that.", "bot");
      } catch (e) {
        hideTyping();
        addMessage("⚠️ Network error. Please try again.", "bot");
      }
    }
  
    sendBtn.addEventListener("click", () => sendMessage(input.value));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") sendMessage(input.value);
    });
  
    quickReplies.querySelectorAll("button").forEach(btn => {
      btn.addEventListener("click", () => sendMessage(btn.dataset.q));
    });
  })();