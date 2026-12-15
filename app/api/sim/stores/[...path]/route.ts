import { handleSimulatorRequest } from "@/lib/simulator/http";
import { appSimulator } from "@/lib/server/simulator";

/** The simulated Store System of every Store code (ADR 0002); 404 while the simulator setting is off. */
export async function GET(request: Request, ctx: RouteContext<"/api/sim/stores/[...path]">) {
  const simulator = appSimulator();
  if (!simulator) return Response.json({ error: "Not found" }, { status: 404 });
  const { path } = await ctx.params;
  return handleSimulatorRequest(simulator, request, path);
}
