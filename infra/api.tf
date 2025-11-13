###############################################################################
# Package Lambda code from app.py into a ZIP archive
###############################################################################
data "archive_file" "lambda_zip" {
  type        = "zip"
  source_dir  = "${path.root}/../api"
  output_path = "${path.root}/.build/api.zip"
}

###############################################################################
# IAM role for Lambda
###############################################################################
data "aws_iam_policy_document" "assume_lambda" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "lambda_role" {
  name               = "${var.project_name}-lambda-role"
  assume_role_policy = data.aws_iam_policy_document.assume_lambda.json
}

resource "aws_iam_role_policy_attachment" "basic_logs" {
  role       = aws_iam_role.lambda_role.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

###############################################################################
# Lambda function (single Lambda for all routes)
###############################################################################
resource "aws_lambda_function" "api" {
  function_name    = "${var.project_name}-api"
  role             = aws_iam_role.lambda_role.arn
  runtime          = "python3.12"
  handler          = "app.handler"
  timeout          = 15

  filename         = data.archive_file.lambda_zip.output_path
  source_code_hash = data.archive_file.lambda_zip.output_base64sha256

  environment {
    variables = {
      MESH_CLIENT_ID     = var.mesh_client_id
      MESH_CLIENT_SECRET = var.mesh_client_secret
    }
  }
}

###############################################################################
# API Gateway (HTTP API v2) with CORS
###############################################################################
resource "aws_apigatewayv2_api" "http_api" {
  name          = "${var.project_name}-http"
  protocol_type = "HTTP"

  cors_configuration {
    allow_origins = ["*"]
    allow_methods = ["GET", "POST", "OPTIONS"]
    allow_headers = ["Content-Type", "Authorization"]
  }
}

###############################################################################
# Integration (proxy to Lambda)
###############################################################################
resource "aws_apigatewayv2_integration" "lambda_proxy" {
  api_id                 = aws_apigatewayv2_api.http_api.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.api.arn
  payload_format_version = "2.0"
}

###############################################################################
# Routes
###############################################################################

# POST /mesh/link-token
resource "aws_apigatewayv2_route" "post_linktoken" {
  api_id    = aws_apigatewayv2_api.http_api.id
  route_key = "POST /mesh/link-token"
  target    = "integrations/${aws_apigatewayv2_integration.lambda_proxy.id}"
}

# POST /mesh/link-token/sepolia
resource "aws_apigatewayv2_route" "post_linktoken_sepolia" {
  api_id    = aws_apigatewayv2_api.http_api.id
  route_key = "POST /mesh/link-token/sepolia"
  target    = "integrations/${aws_apigatewayv2_integration.lambda_proxy.id}"
}

# POST /mesh/session
resource "aws_apigatewayv2_route" "post_session" {
  api_id    = aws_apigatewayv2_api.http_api.id
  route_key = "POST /mesh/session"
  target    = "integrations/${aws_apigatewayv2_integration.lambda_proxy.id}"
}

# GET /mesh/portfolio
resource "aws_apigatewayv2_route" "get_portfolio" {
  api_id    = aws_apigatewayv2_api.http_api.id
  route_key = "GET /mesh/portfolio"
  target    = "integrations/${aws_apigatewayv2_integration.lambda_proxy.id}"
}

#POST /mesh/transfer
resource "aws_apigatewayv2_route" "post_transfer" {
  api_id    = aws_apigatewayv2_api.http_api.id
  route_key = "POST /mesh/transfer"
  target    = "integrations/${aws_apigatewayv2_integration.lambda_proxy.id}"
}

#POST /mesh/link-token/pay
resource "aws_apigatewayv2_route" "post_linktoken_pay" {
  api_id    = aws_apigatewayv2_api.http_api.id
  route_key = "POST /mesh/link-token/pay"
  target    = "integrations/${aws_apigatewayv2_integration.lambda_proxy.id}"
}

###############################################################################
# Stage (auto-deploy so changes go live instantly)
###############################################################################
resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.http_api.id
  name        = "$default"
  auto_deploy = true
}

###############################################################################
# Allow API Gateway to invoke Lambda
###############################################################################
resource "aws_lambda_permission" "allow_apigw" {
  statement_id  = "AllowAPIGatewayInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http_api.execution_arn}/*/*"
}

###############################################################################
# Output
###############################################################################
output "api_base_url" {
  value       = aws_apigatewayv2_api.http_api.api_endpoint
  description = "Use this base URL in index.html for calling /mesh/link-token, /mesh/session, /mesh/portfolio"
}