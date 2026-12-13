# AcademiaSync

Full-stack academic management platform built with Nuxt 3, Vue 3, TypeScript, NestJS, Prisma, and PostgreSQL. Supports role-based academic workflows and Outcomes-Based Education (OBE).

## Live deployment

- Frontend: https://academiasync-frontend-web-2026.onrender.com
- Backend API: https://academiasync-dev.onrender.com
- API documentation: https://academiasync-dev.onrender.com/api/docs

## Repository structure

- `src/` - NestJS backend application
- `prisma/` - Prisma schema, migrations, and seed
- `test/` - Backend end-to-end tests
- `frontend/` - Nuxt frontend application
- `docs/` - API and frontend project documentation

## Backend development

Install dependencies:

```bash
npm ci
```

Generate Prisma Client:

```bash
npx prisma generate
```

Build the backend:

```bash
npm run build
```

Configure backend environment variables using `.env.example` as a reference. Never commit actual credentials or secrets.

## Frontend development

```bash
cd frontend
npm install
npm run dev
```

The deployed frontend uses the configured backend API proxy. Its Render environment uses:

```env
NUXT_PUBLIC_API_BASE=/backend-api/api/v1
```

## Deployment

The backend and frontend are deployed as separate Render services from this repository.

Backend build:

```bash
npm ci --include=dev && npx prisma generate && npm run build
```

Frontend build:

```bash
npm install && npm run build
```

Frontend start:

```bash
node .output/server/index.mjs
```

Keep deployment environment variables configured in Render rather than committing `.env` files.

## Documentation

- `docs/AcademiaSync_API_Postman_Collection.json`
- `docs/AcademiaSync_OpenAPI_Swagger.json`
- `docs/AcademiaSync_Frontend_Final_Documentation.docx`
