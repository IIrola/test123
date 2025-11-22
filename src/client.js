// client.js
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import OpenAI from "openai";
import dotenv from "dotenv";

dotenv.config();

// 1. Configuración de DeepSeek (Usando SDK de OpenAI)
const openai = new OpenAI({
  baseURL: process.env.LLM_API_URL, 
  apiKey: process.env.LLM_API_KEY
});

async function main() {
  // ---------------------------------------------------------
  // A. CONECTAR CON TU SERVIDOR MCP LOCAL
  // ---------------------------------------------------------
  // Esto arranca tu archivo 'index.js' como un subproceso
  const transport = new StdioClientTransport({
    command: "node",
    args: ["src/index.js"],
    stderr: "inherit" // <--- ¡IMPORTANTE! Esto te mostrará los logs del servidor en tu consola
  });
  const mcpClient = new Client(
    { name: "Cliente", version: "1.0.0" },
    { capabilities: {} }
  );

  await mcpClient.connect(transport);
  console.log("✅ Conectado al servidor MCP local.");

  // ---------------------------------------------------------
  // B. OBTENER LAS HERRAMIENTAS DEL SERVIDOR
  // ---------------------------------------------------------
  const toolsList = await mcpClient.listTools();
  
  // Convertimos el formato de MCP al formato que entiende DeepSeek/OpenAI
  const tools = toolsList.tools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema, // MCP usa JSON Schema, igual que OpenAI
    },
  }));

  // ---------------------------------------------------------
  // C. CICLO DE CONVERSACIÓN (CHAT)
  // ---------------------------------------------------------
  // Ejemplo: Pregunta inicial del usuario
  const userQuery = "Necesito renovar mi licencia de conducir, ¿qué requisitos piden y cuánto cuesta?";
  
  console.log(`\n👤 Usuario: ${userQuery}\n`);

  let messages = [
    { role: "system", content: process.env.SYSTEM_PROMPT },
    { role: "user", content: userQuery }
  ];

  // Llamada inicial a LLM
  let response = await openai.chat.completions.create({
    model: process.env.LLM_MODEL,
    messages: messages,
    tools: tools,
  });

  let responseMessage = response.choices[0].message;

  // ---------------------------------------------------------
  // D. MANEJO DE USO DE HERRAMIENTAS (TOOL CALLS)
  // ---------------------------------------------------------
  // Si LLM decide que necesita usar una herramienta...
  while (responseMessage.tool_calls) {
    // 1. Añadimos la intención de la IA al historial
    messages.push(responseMessage);
    
    console.log("🤖 LLM quiere usar herramientas:");

    // 2. Iteramos sobre las herramientas que pidió (puede pedir varias a la vez)
    for (const toolCall of responseMessage.tool_calls) {
      const toolName = toolCall.function.name;
      const toolArgs = JSON.parse(toolCall.function.arguments);

      console.log(`   👉 Ejecutando: ${toolName} con args:`, toolArgs);

      // 3. EJECUTAMOS LA HERRAMIENTA EN TU SERVIDOR MCP
      // Aquí es donde ocurre la magia: Cliente -> Servidor MCP -> SQLite -> Resultado
      const result = await mcpClient.callTool({
        name: toolName,
        arguments: toolArgs,
      });

      const toolOutput = result.content[0].text;
      console.log(`   ✅ Resultado recibido (longitud: ${toolOutput.length} chars)`);

      // 4. Añadimos el resultado al historial de mensajes
      messages.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: toolOutput,
      });
    }

    // 5. Volvemos a llamar a LLM con la nueva información
    response = await openai.chat.completions.create({
      model: process.env.LLM_MODEL,
      messages: messages,
      tools: tools,
    });

    responseMessage = response.choices[0].message;
  }

  // ---------------------------------------------------------
  // E. RESPUESTA FINAL
  // ---------------------------------------------------------
  console.log("\n🤖 Respuesta Final:\n");
  console.log(responseMessage.content);

  // Cerrar conexión
  await transport.close();
}

main().catch(console.error);