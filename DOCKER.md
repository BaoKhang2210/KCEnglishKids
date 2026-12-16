# Hướng dẫn đóng gói & chạy KCEnglishKids bằng Docker

## Kiến trúc container
`docker-compose.yml` chạy trọn bộ 3 dịch vụ chính:
- **`mongo`** (`mongo:7`): Cơ sở dữ liệu MongoDB (lưu bền vững trong volume `kc_mongo_data`).
- **`backend`** (`KCEnglishKids_BE/Dockerfile`): Node.js 22 Alpine phục vụ Express API trên cổng `5000`, tích hợp sẵn `shared/` và `client/public/images`.
- **`frontend`** (`client/Dockerfile`): Multi-stage Vite build + `nginx:1.27-alpine` phục vụ ứng dụng React SPA trên cổng `8080` và tự động reverse proxy `/api/*` sang `backend:5000`.

---

## 1. Cấu hình biến môi trường
Tạo file `.env.docker` từ file mẫu:
```powershell
Copy-Item .env.docker.example .env.docker
```
Mở `.env.docker` và đặt `JWT_SECRET` (chuỗi ngẫu nhiên dài). Nếu muốn dùng MongoDB Atlas hoặc Gemini AI, điền `MONGODB_URI`, `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL`.

---

## 2. Build & khởi chạy toàn bộ hệ thống
```powershell
docker compose --env-file .env.docker up -d --build
```

Sau khi khởi động xong:
- **Ứng dụng Web (Frontend)**: http://localhost:8080
- **Backend API Health**: http://localhost:5000/api/health
- **Backend DB Readiness**: http://localhost:5000/api/ready

---

## 3. Khởi tạo dữ liệu mẫu (Seed DB lần đầu)
Nếu dùng MongoDB container mới tinh (chưa có dữ liệu):
```powershell
docker compose --env-file .env.docker --profile seed run --rm seed
```
(Tùy chọn) Seed thêm thư viện video:
```powershell
docker compose --env-file .env.docker exec backend npm run seed:video
```

---

## 4. Các lệnh vận hành thường dùng
- Xem trạng thái container & healthcheck:
  ```powershell
  docker compose ps
  ```
- Xem log realtime:
  ```powershell
  docker compose logs -f backend frontend
  ```
- Dừng hệ thống (giữ nguyên dữ liệu MongoDB):
  ```powershell
  docker compose down
  ```
- Dừng và **xóa sạch volume dữ liệu** (reset hoàn toàn):
  ```powershell
  docker compose down -v
  ```
