import React, { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

const DEFAULT_URL = ""; // mismo servidor, via Nginx
const DEFAULT_MODEL = "qwen2.5-coder:1.5b";

function Main() {
  const [url, setUrl] = useState(DEFAULT_URL);
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [models, setModels] = useState([]);
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState("");
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [thinking, setThinking] = useState(false);

  const controllerRef = useRef(null);
  const bottomRef = useRef(null);

  // Mantener el chat desplazado hacia abajo
  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: "smooth"
    });
  }, [messages]);

  // Comprobar conexión con Ollama y cargar modelos
  async function checkConnection() {
    setError("");

    try {
      const response = await fetch(`${url}/api/tags`);

      if (!response.ok) {
        throw new Error("No se pudo conectar con Ollama");
      }

      const data = await response.json();

      setModels(data.models || []);
      setConnected(true);

      if (
        data.models?.some(m => m.name === DEFAULT_MODEL)
      ) {
        setModel(DEFAULT_MODEL);
      }

    } catch (err) {
      setConnected(false);
      setModels([]);
      setError(
        "Error de conexión: " + err.message
      );
    }
  }

  // Comprobar conexión al iniciar
  useEffect(() => {
    checkConnection();
  }, []);

  // Detener generación
  function stopGeneration() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setLoading(false);
    setThinking(false);
  }

  // Enviar mensaje a Ollama
  async function sendMessage() {
    if (!prompt.trim() || loading) return;

    const userMessage = {
      role: "user",
      content: prompt
    };

    const conversation = [...messages, userMessage];

    setMessages([
      ...conversation,
      {
        role: "assistant",
        content: ""
      }
    ]);

    setPrompt("");
    setLoading(true);
    setThinking(true);
    setError("");

    const controller = new AbortController();
    controllerRef.current = controller;

    try {
      const response = await fetch(`${url}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: conversation,
          stream: true,
          options: {
            temperature: 0.3,
            num_ctx: 2048
          }
        })
      });

      if (!response.ok) {
        throw new Error(
          `Ollama respondió con HTTP ${response.status}`
        );
      }

      if (!response.body) {
        throw new Error("No se recibió un stream de respuesta");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      let accumulated = "";
      let buffer = "";

      setThinking(false);

      while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        buffer += decoder.decode(value, {
          stream: true
        });

        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.trim()) continue;

          const data = JSON.parse(line);

          if (data.message?.content) {
            accumulated += data.message.content;

            setMessages(prev => {
              const updated = [...prev];

              updated[updated.length - 1] = {
                role: "assistant",
                content: accumulated
              };

              return updated;
            });
          }

          if (data.error) {
            throw new Error(data.error);
          }
        }
      }

      // Procesar cualquier dato pendiente
      if (buffer.trim()) {
        const data = JSON.parse(buffer);

        if (data.message?.content) {
          accumulated += data.message.content;
        }

        if (data.error) {
          throw new Error(data.error);
        }
      }

      setMessages(prev => {
        const updated = [...prev];

        updated[updated.length - 1] = {
          role: "assistant",
          content: accumulated || "El modelo no generó texto."
        };

        return updated;
      });

    } catch (err) {
      if (err.name === "AbortError") {
        setError("Generación detenida.");
      } else {
        setError(err.message);

        setMessages(prev => {
          const updated = [...prev];

          if (
            updated.length &&
            updated[updated.length - 1].role === "assistant" &&
            !updated[updated.length - 1].content
          ) {
            updated.pop();
          }

          return updated;
        });
      }
    } finally {
      setLoading(false);
      setThinking(false);
      controllerRef.current = null;
    }
  }

  function clearChat() {
    stopGeneration();
    setMessages([]);
    setError("");
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  return (
    <div className="min-h-screen bg-[#0b0d12] text-gray-100 flex flex-col">

      {/* HEADER */}
      <header className="border-b border-white/10 px-6 py-4 flex justify-between items-center">

        <div>
          <h1 className="text-xl font-bold tracking-tight">
            DevAI <span className="text-blue-400">Lab</span>
          </h1>

          <p className="text-xs text-gray-500">
            Local AI Playground · Ollama
          </p>
        </div>

        <div className="flex items-center gap-2 text-sm">

          <span className={`w-2 h-2 rounded-full ${
            connected ? "bg-green-400" : "bg-red-400"
          }`} />

          <span className="text-gray-400">
            {connected ? "Conectado" : "Desconectado"}
          </span>

        </div>

      </header>

      {/* CONFIGURATION */}
      <section className="border-b border-white/10 bg-[#10131a] p-4">

        <div className="max-w-5xl mx-auto grid md:grid-cols-3 gap-3">

          <div>
            <label className="text-xs text-gray-500 block mb-2">
              Ollama API
            </label>

            <input
              value={url}
              onChange={e => setUrl(e.target.value)}
              className="w-full bg-[#090b10] border border-white/10 rounded-lg p-3 text-sm outline-none focus:border-blue-500"
              placeholder="Automático (este servidor)"
            />
          </div>

          <div>
            <label className="text-xs text-gray-500 block mb-2">
              Modelo
            </label>

            <select
              value={model}
              onChange={e => setModel(e.target.value)}
              className="w-full bg-[#090b10] border border-white/10 rounded-lg p-3 text-sm outline-none"
            >
              {models.length === 0 && (
                <option value={DEFAULT_MODEL}>
                  {DEFAULT_MODEL}
                </option>
              )}

              {models.map(m => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">

            <button
              onClick={checkConnection}
              className="flex-1 bg-blue-600 hover:bg-blue-500 rounded-lg p-3 text-sm font-medium transition"
            >
              Comprobar conexión
            </button>

            <button
              onClick={clearChat}
              className="bg-white/5 hover:bg-white/10 rounded-lg p-3 text-sm transition"
              title="Limpiar conversación"
            >
              Limpiar
            </button>

          </div>

        </div>

        <div className="max-w-5xl mx-auto mt-3 flex gap-2 text-xs text-gray-500">
          <span>Modelo seleccionado:</span>
          <span className="text-blue-400">{model}</span>
        </div>

      </section>

      {/* CHAT */}
      <main className="flex-1 w-full max-w-5xl mx-auto p-4 flex flex-col">

        <div className="flex-1 space-y-5 py-5">

          {messages.length === 0 && (

            <div className="min-h-[350px] flex flex-col justify-center items-center text-center">

              <div className="text-5xl mb-5">
                {"</>"}
              </div>

              <h2 className="text-2xl font-semibold mb-2">
                Prueba tu modelo de programación
              </h2>

              <p className="text-gray-500 text-sm max-w-md">
                Envía código, solicita explicaciones,
                genera funciones o pide que encuentre errores.
              </p>

              <div className="grid sm:grid-cols-2 gap-3 mt-8 w-full max-w-xl">

                {[
                  "Crea una API REST con Django",
                  "Explícame los Docker Volumes",
                  "Crea un componente React con TypeScript",
                  "Escribe un módulo Terraform para Docker"
                ].map((item, i) => (

                  <button
                    key={i}
                    onClick={() => setPrompt(item)}
                    className="text-left p-4 rounded-xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.06] text-sm text-gray-400 transition"
                  >
                    {item}
                  </button>

                ))}

              </div>

            </div>

          )}

          {messages.map((message, index) => (

            <div
              key={index}
              className={`flex gap-3 ${
                message.role === "user"
                  ? "justify-end"
                  : "justify-start"
              }`}
            >

              {message.role === "assistant" && (
                <div className="w-9 h-9 rounded-lg bg-blue-600/20 text-blue-400 flex items-center justify-center shrink-0">
                  AI
                </div>
              )}

              <div className={`max-w-[85%] rounded-2xl p-4 text-sm leading-7 whitespace-pre-wrap break-words ${
                message.role === "user"
                  ? "bg-blue-600 text-white"
                  : "bg-[#171b24] border border-white/5 text-gray-200"
              }`}>

                {message.content || (
                  <span className="text-gray-500 animate-pulse">
                    Generando respuesta...
                  </span>
                )}

              </div>

              {message.role === "user" && (
                <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                  Tú
                </div>
              )}

            </div>

          ))}

          {thinking && (
            <p className="text-xs text-gray-500 animate-pulse">
              El modelo está pensando...
            </p>
          )}

          <div ref={bottomRef} />

        </div>

        {/* ERRORS */}
        {error && (
          <div className="mb-3 bg-red-500/10 border border-red-500/20 text-red-300 p-3 rounded-lg text-sm">
            {error}
          </div>
        )}

        {/* INPUT */}
        <div className="sticky bottom-0 bg-[#0b0d12] py-4">

          <div className="flex gap-2 items-end bg-[#171b24] border border-white/10 rounded-2xl p-3 focus-within:border-blue-500/50">

            <textarea
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Pregúntale algo a Qwen2.5-Coder..."
              rows={2}
              disabled={loading}
              className="flex-1 bg-transparent resize-none outline-none text-sm p-2 placeholder:text-gray-600 disabled:opacity-50"
            />

            {loading ? (

              <button
                onClick={stopGeneration}
                className="bg-red-600 hover:bg-red-500 p-3 rounded-xl text-sm"
              >
                Detener
              </button>

            ) : (

              <button
                onClick={sendMessage}
                disabled={!prompt.trim()}
                className="bg-blue-600 hover:bg-blue-500 disabled:opacity-30 disabled:cursor-not-allowed p-3 rounded-xl text-sm"
              >
                Enviar
              </button>

            )}

          </div>

          <p className="text-center text-[11px] text-gray-600 mt-3">
            DevAI Lab · Respuestas generadas localmente por Ollama
          </p>

        </div>

      </main>

    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Main />
  </React.StrictMode>
);
