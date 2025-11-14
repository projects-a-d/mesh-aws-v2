# Mesh AWS Demo – Link, Pay, and Holdings

This project is a small end-to-end demo that showcases integrating [Mesh](https://www.meshconnect.com/) with an AWS-based backend:

- **Frontend**: Static site (HTML/JS/CSS) hosted on **S3 + CloudFront**
- **Backend**: **AWS Lambda + HTTP API (API Gateway v2)** written in Python
- **Mesh**:
  - Opens Mesh Link to connect a sandbox account
  - Creates a backend session using Mesh APIs
  - Fetches holdings
  - Initiates a “Pay 50 USDC” flow

---

## Architecture

**High-level flow:**

1. User opens the CloudFront URL and loads the static site from S3.
2. Clicking **Open Mesh** (or the Pay button) launches Mesh Link.
3. When the user connects an account, Mesh fires an `integrationConnected` event.
4. The frontend calls the backend `POST /mesh/session` to create a session.
5. Once a session exists:
   - **Get Holdings** becomes enabled.
   - The frontend calls `GET /mesh/portfolio` (or equivalent) via API Gateway.
6. All backend logic lives in a single Lambda (Python) that talks to Mesh.

**AWS resources (via Terraform under `infra/`):**

- `aws_lambda_function` – Python handler (`app.py`)
- `aws_apigatewayv2_api` – HTTP API for `/mesh/*` routes
- `aws_s3_bucket` – Private bucket hosting `web/` assets
- `aws_cloudfront_distribution` – CDN in front of the S3 bucket
- IAM roles & permissions for Lambda and execution
- Outputs:
  - `api_base_url` – Base URL for the HTTP API
  - `web_bucket_name` – S3 bucket for static files
  - `cloudfront_url` – Public URL for the frontend

