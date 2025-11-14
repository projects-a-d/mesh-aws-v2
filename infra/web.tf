###############################################################################
# S3 bucket for static web assets (index.html, mesh.js, styles.css)
###############################################################################
resource "aws_s3_bucket" "web" {
  bucket = "${var.project_name}-web" # must be globally unique; tweak if needed
}

# Allow the bucket to be publicly readable (for a quick demo)
resource "aws_s3_bucket_public_access_block" "web" {
  bucket = aws_s3_bucket.web.id

  block_public_acls       = false
  block_public_policy     = false
  ignore_public_acls      = false
  restrict_public_buckets = false
}

resource "aws_s3_bucket_website_configuration" "web" {
  bucket = aws_s3_bucket.web.id

  index_document {
    suffix = "index.html"
  }
}

resource "aws_s3_bucket_policy" "web_public" {
  bucket = aws_s3_bucket.web.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "PublicReadForWebsite"
        Effect    = "Allow"
        Principal = "*"
        Action    = ["s3:GetObject"]
        Resource  = "${aws_s3_bucket.web.arn}/*"
      }
    ]
  })
}

###############################################################################
# CloudFront distribution in front of the S3 static website
###############################################################################
resource "aws_cloudfront_distribution" "web" {
  enabled             = true
  default_root_object = "index.html"

  origin {
    domain_name = aws_s3_bucket_website_configuration.web.website_endpoint
    origin_id   = "s3-web-${aws_s3_bucket.web.id}"

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "http-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  default_cache_behavior {
    target_origin_id       = "s3-web-${aws_s3_bucket.web.id}"
    viewer_protocol_policy = "redirect-to-https"

    allowed_methods = ["GET", "HEAD"]
    cached_methods  = ["GET", "HEAD"]

    forwarded_values {
      query_string = false
      cookies {
        forward = "none"
      }
    }
  }

  price_class = "PriceClass_100"

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

###############################################################################
# Outputs
###############################################################################
output "cloudfront_url" {
  value       = "https://${aws_cloudfront_distribution.web.domain_name}"
  description = "URL of the CloudFront distribution serving the frontend"
}

output "web_bucket_name" {
  value       = aws_s3_bucket.web.bucket
  description = "S3 bucket where the web assets should be uploaded"
}