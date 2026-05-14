
## Getting Started

**Don't forget to have .env file with NEXT_PUBLIC_API_URL with http://localhost:8000/, and with BACKEND_BASE_URL, EXTERNAL_DB_API (both variables currently point to the same backend API URL that Sam provided)**

**also add env file to web_reember folder as well**

**NOTE! If some request fails with 403 "Authentication credentials were not provided.", you need to add into the request either:  
header Authorization: `Bearer ${token}` 
or 
credentials: "include"**



### 1. Backend
Install dependencies and run server:
```bash
pip install -r requirements.txt

python manage.py makemigrations
python manage.py migrate
python manage.py runserver
```

The backend will run at: http://localhost:8000

### 2. Frontend
Then run the development server:

```bash
cd web_reember

npm install
npm run dev
```

**Open [http://localhost:3000](http://localhost:3000) for result.**






# test_app (Next.js)

Minimal Next.js app with a basic authentication flow using the Django backend hosted at:

`https://rs7vip8vmn.us-east-1.awsapprunner.com/`

## What it does

- Registration page creates users with email/password via backend: `POST /api/auth/register`.
- Confirmation page verifies sign-up code via backend: `POST /api/auth/confirm-signup`.
- Login page signs in with email/password via backend: `POST /api/auth/login`.
- After login, app stores JWT in an `httpOnly` cookie.
- Protected dashboard validates session via backend endpoint: `GET /api/auth/me`.
- Logout clears the session cookie.

## Backend used

By default this app points to:

`https://rs7vip8vmn.us-east-1.awsapprunner.com`

Override with env var if needed:

`BACKEND_BASE_URL=https://your-backend`

## Run locally

1. Install dependencies:
   - `npm install`
2. Optional: create `.env.local`:
   - `BACKEND_BASE_URL=https://rs7vip8vmn.us-east-1.awsapprunner.com`
3. Start dev server:
   - `npm run dev`
4. Open:
   - `http://localhost:3000`

## Routes

- `/login` login page
- `/register` registration page
- `/confirm-signup` signup confirmation page
- `/` redirects to `/login`
- `/dashboard` protected page
- `/dashboard` now includes media upload/fetch examples for image/video endpoints
- `/api/login` local route that signs in via backend and sets cookie
- `/api/register` local route that proxies backend registration
- `/api/confirm-signup` local route that proxies backend confirmation
- `/api/resend-signup-code` local route that proxies backend resend-code
- `/api/logout` local route that clears cookie
- `/api/session` local route that checks current session against backend
- `/api/media/images/fetch-url` local proxy for image fetch URL generation
- `/api/media/videos/fetch-url` local proxy for video fetch URL generation
- `/api/media/examples/image-upload` example route: file upload via signed URL + fetch URL
- `/api/media/examples/video-upload` example route: file upload via signed URL + fetch URL
- `/api/media/examples/video-upload-multipart` example route: multipart video upload (large files)
