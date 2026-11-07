import {
  type CreateSaleResponse,
  createSaleRequestSchema,
  type DeletedCountResponse,
  deleteHeldSalesQuerySchema,
  type HeldSalesResponse,
  holdSaleRequestSchema,
  type ReceiptSavedResponse,
  type ReserveSaleNumberResponse,
  type ResumeHeldSaleResponse,
  type SaleImportPreviewResponse,
  type SaleResponse,
  type SalesResponse,
  saleImportRequestSchema,
  salesQuerySchema,
  voidReasonText,
  voidRequestSchema,
} from '@toko-podomoro/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { currentActor, currentUser, requireApproval, requireUser } from '../auth/session';
import type { ServiceContext } from '../services/context';
import {
  downloadHeldDraft,
  downloadReceipt,
  openReceipt,
  openReceiptFolder,
  saveReceipt,
} from '../services/receipt-service';
import { buildSaleImportTemplate } from '../services/sale-import-file';
import { previewSaleImport } from '../services/sale-import-service';
import {
  createSale,
  deleteHeldSale,
  deleteHeldSalesBefore,
  getSale,
  holdSale,
  listHeld,
  reserveSaleNumber,
  resumeHeldSale,
  searchSales,
  voidSale,
} from '../services/sale-service';

const idParamsSchema = z.object({ id: z.string().min(1) });

/** The import file travels base64-encoded in JSON (5 MB file limit). */
const SALE_IMPORT_BODY_LIMIT = 8 * 1024 * 1024;

/** Sales, held sales, and receipts. Open to cashiers (voids arrive in Stage 5). */
export const saleRoutes: FastifyPluginAsync<{ ctx: ServiceContext }> = async (app, { ctx }) => {
  app.addHook('preHandler', requireUser);

  app.post(
    '/sales/reserve-number',
    async (): Promise<ReserveSaleNumberResponse> => ({
      number: reserveSaleNumber(ctx),
    }),
  );

  app.post('/sales', async (request, reply): Promise<CreateSaleResponse> => {
    const input = createSaleRequestSchema.parse(request.body);
    const result = createSale(ctx, currentUser(request), input);
    reply.status(201);
    return result;
  });

  app.get(
    '/sales',
    async (request): Promise<SalesResponse> =>
      searchSales(ctx, salesQuerySchema.parse(request.query)),
  );

  app.post('/sales/import-template', async (_request, reply) =>
    reply
      .header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('content-disposition', 'attachment; filename="Template-Impor-Nota.xlsx"')
      .send(await buildSaleImportTemplate()),
  );

  app.post(
    '/sales/import-preview',
    { bodyLimit: SALE_IMPORT_BODY_LIMIT },
    async (request): Promise<SaleImportPreviewResponse> =>
      previewSaleImport(ctx, saleImportRequestSchema.parse(request.body)),
  );

  app.get('/sales/held', async (): Promise<HeldSalesResponse> => ({ heldSales: listHeld(ctx) }));

  app.post('/sales/held', async (request, reply): Promise<SaleResponse> => {
    const input = holdSaleRequestSchema.parse(request.body);
    const sale = holdSale(ctx, currentUser(request), input);
    reply.status(201);
    return { sale };
  });

  app.post('/sales/held/:id/resume', async (request): Promise<ResumeHeldSaleResponse> => {
    const { id } = idParamsSchema.parse(request.params);
    return resumeHeldSale(ctx, id);
  });

  app.get('/sales/held/:id/receipt.pdf', async (request, reply) => {
    const { id } = idParamsSchema.parse(request.params);
    const { fileName, pdf } = await downloadHeldDraft(ctx, id);
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="${fileName}"`)
      .send(pdf);
  });

  app.delete('/sales/held/:id', async (request): Promise<DeletedCountResponse> => {
    const { id } = idParamsSchema.parse(request.params);
    return { deleted: deleteHeldSale(ctx, currentUser(request), id) };
  });

  app.delete('/sales/held', async (request): Promise<DeletedCountResponse> => {
    const { before } = deleteHeldSalesQuerySchema.parse(request.query);
    return { deleted: deleteHeldSalesBefore(ctx, currentUser(request), before) };
  });

  app.get('/sales/:id', async (request): Promise<SaleResponse> => {
    const { id } = idParamsSchema.parse(request.params);
    return { sale: getSale(ctx, id) };
  });

  app.post(
    '/sales/:id/void',
    {
      preHandler: requireApproval(
        ctx.approvals,
        'sale.void',
        (request) => idParamsSchema.parse(request.params).id,
      ),
    },
    async (request): Promise<SaleResponse> => {
      const { id } = idParamsSchema.parse(request.params);
      const input = voidRequestSchema.parse(request.body ?? {});
      return { sale: voidSale(ctx, currentActor(request), id, voidReasonText(input)) };
    },
  );

  app.post('/sales/:id/receipt', async (request): Promise<ReceiptSavedResponse> => {
    const { id } = idParamsSchema.parse(request.params);
    return saveReceipt(ctx, 'sale', id);
  });

  app.post('/sales/:id/receipt/open', async (request, reply) => {
    const { id } = idParamsSchema.parse(request.params);
    openReceipt(ctx, 'sale', id);
    return reply.status(204).send();
  });

  app.get('/sales/:id/receipt.pdf', async (request, reply) => {
    const { id } = idParamsSchema.parse(request.params);
    const { fileName, pdf } = await downloadReceipt(ctx, 'sale', id);
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="${fileName}"`)
      .send(pdf);
  });

  app.post('/receipts/open-folder', async (_request, reply) => {
    openReceiptFolder(ctx);
    return reply.status(204).send();
  });
};
