import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { searchProgramas, getProgramaDetalle } from "./db.js";

// Crear servidor MCP
const server = new McpServer({
  name: "GobiernoQROO_Bot",
  version: "1.0.0",
});

// ---------------------------------------------------------
// HERRAMIENTA 1: Buscar Trámites
// ---------------------------------------------------------
// Esta herramienta ayuda al modelo a encontrar el ID correcto.
server.tool(
  "buscar_tramites",
  {
    query: z.string().describe("Palabra clave para buscar (ej. 'beca', 'licencia', 'salud')"),
  },
  async ({ query }) => {
    const resultados = await searchProgramas(query);
    
    if (resultados.length === 0) {
      return {
        content: [{ type: "text", text: "No se encontraron trámites con esa búsqueda." }],
      };
    }

    // Formateamos una respuesta ligera para que la IA elija
    const textoRespuesta = resultados.map(t => 
      `[ID: ${t.id}] ${t.nombre} (Institución: ${t.institucion}) - ${t.categoria}`
    ).join("\n");

    return {
      content: [{ type: "text", text: `Resultados encontrados:\n${textoRespuesta}` }],
    };
  }
);

// ---------------------------------------------------------
// HERRAMIENTA 2: Obtener Detalles Completos
// ---------------------------------------------------------
// Una vez que la IA tiene el ID, usa esto para sacar TODOS los datos y requisitos.
server.tool(
  "obtener_detalle_tramite",
  {
    id: z.number().describe("El ID numérico del trámite o programa"),
  },
  async ({ id }) => {
    const detalle = await getProgramaDetalle(id);

    if (!detalle) {
      return {
        content: [{ type: "text", text: "Error: No existe un trámite con ese ID." }],
      };
    }

    // Convertimos el objeto JSON a texto legible para la IA
    // Nota: JSON.stringify es suficiente, la IA lo entiende perfecto.
    return {
      content: [{ type: "text", text: JSON.stringify(detalle, null, 2) }],
    };
  }
);

// ---------------------------------------------------------
// INICIAR SERVIDOR (Transporte STDIO)
// ---------------------------------------------------------
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("🚀 Servidor MCP de Gobierno listo en Stdio.");
}

import express from "express";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";

const app = express();

app.get("/sse", async (req, res) => {
  const transport = new SSEServerTransport("/messages", res);
  await server.connect(transport);
});

app.post("/messages", async (req, res) => {
  // Manejo de mensajes entrantes del protocolo MCP
  // (Requiere implementación adicional del transport handler, 
  // pero el SDK oficial facilita esto en la documentación de SSE).
});

app.listen(3000, () => console.error("Servidor MCP corriendo en puerto 3000"));