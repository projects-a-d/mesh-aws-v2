variable "project_name" {
  default = "mesh-aws-v2"
}

variable "region" {
  default = "us-east-1"
}

variable "mesh_client_id" {
  type      = string
  sensitive = true
}

variable "mesh_client_secret" {
  type      = string
  sensitive = true
}