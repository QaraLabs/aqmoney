// What the MCP tools keep outside the diff protocol (src/mcp).
import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Financial context: records of what the user said and structured goals. `data` is the item's
 * JSON without its id and type. A deleted item stays as a row, so a retried creation is told it
 * was deleted.
 */
export const mcpContextItems = sqliteTable(
  "mcp_context_items",
  {
    space: integer("space").notNull(),
    id: text("id").notNull(),
    type: text("type", { enum: ["record", "goal"] }).notNull(),
    data: text("data").notNull(),
    created: integer("created").notNull(),
    changed: integer("changed").notNull(),
    deleted: integer("deleted", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.space, table.id] })],
);

/**
 * The schedules (reminders) made through MCP. Only these get new payments as time passes: other
 * clients push their own.
 */
export const mcpSchedules = sqliteTable(
  "mcp_schedules",
  {
    space: integer("space").notNull(),
    id: text("id").notNull(),
  },
  (table) => [primaryKey({ columns: [table.space, table.id] })],
);
