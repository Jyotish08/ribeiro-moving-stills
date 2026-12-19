import type { IncomingMessage, ServerResponse } from "node:http";
import { FileRepository } from "../storage/FileRepository.js";
import { handleHumanCommandRoute } from "./humanCommands.js";

/**
 * Shared single-writer local app service mounted into the existing MCP HTTP server
 * so Connected Web UI and MCP clients operate against the exact same ARA_MEMORY_DIR.
 */
export class LocalAppService {
  public readonly repository: FileRepository;

  constructor(rootDir?: string) {
    this.repository = new FileRepository(rootDir);
  }

  async handleRequest(
    req: IncomingMessage,
    res: ServerResponse,
    url: URL,
  ): Promise<boolean> {
    return handleHumanCommandRoute(this.repository, req, res, url);
  }
}

export const localAppService = new LocalAppService();
