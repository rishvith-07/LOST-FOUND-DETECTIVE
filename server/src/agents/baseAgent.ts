import type { ZodSchema } from 'zod';
import { db } from '../db/database.js';

export interface AgentContext {
  workflowEventId?: string;
  triggerEntityType: string;
  triggerEntityId: string;
}

export interface AgentRunResult<TOutput> {
  executionId: string;
  agentName: string;
  status: 'completed' | 'requires_approval';
  providerUsed: string;
  fallbackUsed: boolean;
  output: TOutput;
}

export abstract class BaseAgent<TInput, TOutput> {
  abstract readonly agentName: string;
  abstract readonly permissions: string[];
  abstract readonly inputSchema: ZodSchema<TInput>;
  abstract readonly outputSchema: ZodSchema<TOutput>;

  protected abstract executeCore(
    input: TInput,
    context: AgentContext
  ): Promise<{
    output: TOutput;
    providerUsed: string;
    fallbackUsed: boolean;
    requiresApproval?: boolean;
  }>;

  async run(rawInput: TInput, context: AgentContext, maxRetries = 2): Promise<AgentRunResult<TOutput>> {
    const validatedInput = this.inputSchema.parse(rawInput);

    const execRes = await db.query<{ id: string }>(
      `INSERT INTO agent_executions (
        workflow_event_id, agent_name, trigger_entity_type, trigger_entity_id,
        status, input_payload, attempt_count, started_at
      ) VALUES ($1, $2, $3, $4, 'running', $5::jsonb, 1, NOW())
      RETURNING id`,
      [
        context.workflowEventId ?? null,
        this.agentName,
        context.triggerEntityType,
        context.triggerEntityId,
        JSON.stringify(this.redactLogPayload(validatedInput)),
      ]
    );
    const executionId = execRes.rows[0].id;
    const startMs = Date.now();

    let lastError: unknown;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        if (attempt > 1) {
          await db.query('UPDATE agent_executions SET attempt_count = $1, updated_at = NOW() WHERE id = $2', [
            attempt,
            executionId,
          ]);
        }

        const core = await this.executeCore(validatedInput, context);
        const validatedOutput = this.outputSchema.parse(core.output);
        const finalStatus = core.requiresApproval ? 'requires_approval' : 'completed';
        const durationMs = Date.now() - startMs;

        await db.query(
          `UPDATE agent_executions
           SET status = $1, provider_used = $2, fallback_used = $3,
               output_payload = $4::jsonb, duration_ms = $5,
               completed_at = NOW(), updated_at = NOW()
           WHERE id = $6`,
          [
            finalStatus,
            core.providerUsed,
            core.fallbackUsed,
            JSON.stringify(this.redactLogPayload(validatedOutput)),
            durationMs,
            executionId,
          ]
        );

        return {
          executionId,
          agentName: this.agentName,
          status: finalStatus,
          providerUsed: core.providerUsed,
          fallbackUsed: core.fallbackUsed,
          output: validatedOutput,
        };
      } catch (err) {
        lastError = err;
      }
    }

    const durationMs = Date.now() - startMs;
    const errorMsg = lastError instanceof Error ? lastError.message : 'Agent execution failed';
    await db.query(
      `UPDATE agent_executions
       SET status = 'failed', error_message = $1, duration_ms = $2,
           completed_at = NOW(), updated_at = NOW()
       WHERE id = $3`,
      [errorMsg, durationMs, executionId]
    );
    throw lastError;
  }

  protected redactLogPayload(payload: unknown): unknown {
    if (!payload || typeof payload !== 'object') return payload;
    const clone = { ...(payload as Record<string, unknown>) };
    delete clone.imageBuffer;
    delete clone.expectedAnswerKeywords;
    delete clone.expectedAnswerSummary;
    delete clone.hiddenObservations;
    delete clone.distinctiveFeatures;
    return clone;
  }
}
