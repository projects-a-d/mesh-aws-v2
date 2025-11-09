# Package Lambda code
data "archive_file" "lambda_zip" {
  type        = "zip"
  source_dir  = "${path.root}/../api"
  output_path = "${path.root}/.build/api.zip"
}

# Secrets Manager slot
resource "aws_secretsmanager_secret" "mesh_api" {
  name = "${var.project_name}/mesh-api"
}

# Store credentials
resource "aws_secretsmanager_secret_version" "mesh_api_version" {
  secret_id     = aws_secretsmanager_secret.mesh_api.id
  secret_string = jsonencode({
    client_id     = var.mesh_client_id
    client_secret = var.mesh_client_secret
  })
}

# IAM role for Lambda
resource "aws_iam_role" "lambda_exec" {
  name               = "${var.project_name}-lambda-exec"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

# CloudWatch logs
resource "aws_iam_role_policy_attachment" "lambda_logs" {
  role       = aws_iam_role.lambda_exec.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# Lambda -> Secrets Manager permission
resource "aws_iam_role_policy" "lambda_secret_read" {
  name = "${var.project_name}-read-secret"

  role = aws_iam_role.lambda_exec.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["secretsmanager:GetSecretValue"]
      Resource = aws_secretsmanager_secret.mesh_api.arn
    }]
  })
}

# Lambda function
resource "aws_lambda_function" "api" {
  function_name = "${var.project_name}-api"
  role          = aws_iam_role.lambda_exec.arn
  runtime       = "python3.12"
  handler       = "app.handler"

  filename         = data.archive_file.lambda_zip.output_path
  source_code_hash = data.archive_file.lambda_zip.output_base64sha256

  environment {
    variables = {
      SECRET_NAME = aws_secretsmanager_secret.mesh_api.name
    }
  }
}

# =====================
# API GATEWAY HTTP API
# =====================

resource "aws_apigatewayv2_api" "http_api" {
  name          = "${var.project_name}-http-api"
  protocol_type = "HTTP"

  cors_configuration {
    allow_origins = ["*"]
    allow_methods = ["GET", "POST", "OPTIONS"]
    allow_headers = ["content-type", "authorization"]
  }
}

resource "aws_apigatewayv2_integration" "lambda_proxy" {
  api_id                 = aws_apigatewayv2_api.http_api.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.api.arn
  payload_format_version = "2.0"
}

# Route for link-token
resource "aws_apigatewayv2_route" "link_token" {
  api_id    = aws_apigatewayv2_api.http_api.id
  route_key = "POST /mesh/link-token"
  target    = "integrations/${aws_apigatewayv2_integration.lambda_proxy.id}"
}

# $default (no stage suffix)
resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.http_api.id
  name        = "$default"
  auto_deploy = true
}

# Lambda permission for APIGW
resource "aws_lambda_permission" "allow_apigw" {
  statement_id  = "AllowAPIGatewayInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http_api.execution_arn}/*/*"
}

# Outputs
output "api_base_url" {
  value = aws_apigatewayv2_api.http_api.api_endpoint
}