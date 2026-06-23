# EKS Microservices Scaling Demo

A demo application with **3 Python Flask microservices** and a **React dashboard**, designed to run on **AWS EKS**. Demonstrates **Horizontal Pod Autoscaling (HPA)** and **Karpenter node autoscaling** by allowing users to trigger CPU stress on individual services via a web UI.

## Architecture

```
                    ┌─────────────────────────────────┐
                    │         AWS ALB (Ingress)        │
                    └──────┬──────┬──────┬──────┬─────┘
                           │      │      │      │
                  /api/users /api/products /api/orders  /
                           │      │      │      │
                    ┌──────▼──┐ ┌─▼────────┐ ┌──▼─────────┐ ┌──▼────────┐
                    │  user   │ │ product  │ │   order    │ │ dashboard │
                    │ service │ │ service  │ │  service   │ │  (React)  │
                    │ :5001   │ │ :5002    │ │  :5003     │ │  :3000    │
                    └────┬────┘ └────┬─────┘ └─────┬─────┘ └───────────┘
                         │          │              │
                    ┌────▼──────────▼──────────────▼─────┐
                    │         HPA (autoscaling/v2)       │
                    │     Target: 70% CPU Utilization     │
                    │     Min: 2 → Max: 10 replicas      │
                    └────────────────┬───────────────────┘
                                     │
                    ┌────────────────▼───────────────────┐
                    │     Karpenter (Node Autoscaler)     │
                    │   On-Demand: t3, t3a, m5           │
                    │   Sizes: medium, large             │
                    │   Max CPU: 20 cores                │
                    └────────────────────────────────────┘
```

---

## Prerequisites

Ensure the following tools are installed and configured:

| Tool | Version | Purpose |
|------|---------|---------|
| [AWS CLI](https://aws.amazon.com/cli/) | v2.x | AWS resource management |
| [eksctl](https://eksctl.io/) | v0.170+ | EKS cluster creation |
| [kubectl](https://kubernetes.io/docs/tasks/tools/) | v1.29+ | Kubernetes management |
| [Helm](https://helm.sh/) | v3.x | Package manager for K8s |
| [Docker](https://www.docker.com/) | v20+ | Container image builds |

```bash
# Verify all tools are installed
aws --version
eksctl version
kubectl version --client
helm version
docker --version
```

---

## Step 1: Create EKS Cluster

```bash
# Set variables
export AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export AWS_REGION=ap-south-1
export CLUSTER_NAME=eks-demo-cluster

# Create EKS cluster with eksctl
eksctl create cluster \
  --name $CLUSTER_NAME \
  --region $AWS_REGION \
  --version 1.29 \
  --nodegroup-name eks-demo-ng \
  --node-type t3.medium \
  --nodes 2 \
  --nodes-min 2 \
  --nodes-max 4 \
  --managed \
  --with-oidc

# Verify cluster is running
kubectl get nodes
kubectl cluster-info
```

---

## Step 2: Setup IAM OIDC Provider

> If you used `--with-oidc` in the eksctl command above, the OIDC provider is already created. Otherwise, run:

```bash
# Associate IAM OIDC provider with cluster
eksctl utils associate-iam-oidc-provider \
  --region $AWS_REGION \
  --cluster $CLUSTER_NAME \
  --approve

# Verify OIDC provider
aws eks describe-cluster \
  --name $CLUSTER_NAME \
  --region $AWS_REGION \
  --query "cluster.identity.oidc.issuer" \
  --output text
```

---

## Step 3: Install Metrics Server

> Required for HPA to read CPU/memory metrics from pods.

```bash
# Install metrics server
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml

# Verify metrics server is running
kubectl get deployment metrics-server -n kube-system

# Wait for metrics to be available (may take 1-2 minutes)
kubectl top nodes
kubectl top pods -n eks-demo
```

---

## Step 4: Install AWS Load Balancer Controller

```bash
# Create IAM policy for ALB Controller
curl -O https://raw.githubusercontent.com/kubernetes-sigs/aws-load-balancer-controller/v2.7.1/docs/install/iam_policy.json

aws iam create-policy \
  --policy-name AWSLoadBalancerControllerIAMPolicy \
  --policy-document file://iam_policy.json

# Create IAM service account
eksctl create iamserviceaccount \
  --cluster=$CLUSTER_NAME \
  --namespace=kube-system \
  --name=aws-load-balancer-controller \
  --attach-policy-arn=arn:aws:iam::${AWS_ACCOUNT_ID}:policy/AWSLoadBalancerControllerIAMPolicy \
  --override-existing-serviceaccounts \
  --region $AWS_REGION \
  --approve

# Add Helm repo
helm repo add eks https://aws.github.io/eks-charts
helm repo update

# Install ALB Controller
helm install aws-load-balancer-controller eks/aws-load-balancer-controller \
  -n kube-system \
  --set clusterName=$CLUSTER_NAME \
  --set serviceAccount.create=false \
  --set serviceAccount.name=aws-load-balancer-controller \
  --set region=$AWS_REGION \
  --set vpcId=$(aws eks describe-cluster --name $CLUSTER_NAME --region $AWS_REGION --query "cluster.resourcesVpcConfig.vpcId" --output text)

# Verify installation
kubectl get deployment -n kube-system aws-load-balancer-controller
```

---

## Step 5: Install Karpenter

```bash
# Set Karpenter version
export KARPENTER_VERSION="0.37.0"

# Create IAM roles for Karpenter
eksctl create iamserviceaccount \
  --cluster=$CLUSTER_NAME \
  --name=karpenter \
  --namespace=kube-system \
  --attach-policy-arn="arn:aws:iam::${AWS_ACCOUNT_ID}:policy/KarpenterControllerPolicy-${CLUSTER_NAME}" \
  --region $AWS_REGION \
  --approve

# Tag subnets for Karpenter discovery
# Replace <SUBNET_IDs> with your actual subnet IDs
for SUBNET_ID in <SUBNET_ID_1> <SUBNET_ID_2>; do
  aws ec2 create-tags \
    --resources $SUBNET_ID \
    --tags Key=karpenter.sh/discovery,Value=$CLUSTER_NAME \
    --region $AWS_REGION
done

# Tag security groups for Karpenter discovery
# Replace <SG_ID> with your cluster security group ID
CLUSTER_SG=$(aws eks describe-cluster --name $CLUSTER_NAME --region $AWS_REGION --query "cluster.resourcesVpcConfig.clusterSecurityGroupId" --output text)

aws ec2 create-tags \
  --resources $CLUSTER_SG \
  --tags Key=karpenter.sh/discovery,Value=$CLUSTER_NAME \
  --region $AWS_REGION

# Create Karpenter node IAM role
eksctl create iamidentitymapping \
  --cluster $CLUSTER_NAME \
  --region $AWS_REGION \
  --arn "arn:aws:iam::${AWS_ACCOUNT_ID}:role/KarpenterNodeRole-${CLUSTER_NAME}" \
  --group system:bootstrappers \
  --group system:nodes \
  --username system:node:{{EC2PrivateDNSName}}

# Install Karpenter via Helm
helm registry logout public.ecr.aws || true

helm upgrade --install karpenter oci://public.ecr.aws/karpenter/karpenter \
  --version $KARPENTER_VERSION \
  --namespace kube-system \
  --set "settings.clusterName=$CLUSTER_NAME" \
  --set "settings.interruptionQueue=$CLUSTER_NAME" \
  --set controller.resources.requests.cpu=1 \
  --set controller.resources.requests.memory=1Gi \
  --set controller.resources.limits.cpu=1 \
  --set controller.resources.limits.memory=1Gi \
  --wait

# Verify Karpenter is running
kubectl get pods -n kube-system -l app.kubernetes.io/name=karpenter
```

---

## Step 6: Build & Push Docker Images to ECR

```bash
# Create ECR repositories
for SERVICE in user-service product-service order-service dashboard; do
  aws ecr create-repository \
    --repository-name $SERVICE \
    --region $AWS_REGION \
    --image-scanning-configuration scanOnPush=true || true
done

# Login to ECR
aws ecr get-login-password --region $AWS_REGION | \
  docker login --username AWS --password-stdin ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com

# Build and push user-service
cd user-service
docker build -t ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/user-service:latest .
docker push ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/user-service:latest
cd ..

# Build and push product-service
cd product-service
docker build -t ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/product-service:latest .
docker push ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/product-service:latest
cd ..

# Build and push order-service
cd order-service
docker build -t ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/order-service:latest .
docker push ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/order-service:latest
cd ..

# Build and push dashboard
cd dashboard
docker build -t ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/dashboard:latest .
docker push ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/dashboard:latest
cd ..
```

---

## Step 7: Update Image References in K8s Manifests

Before applying the YAML files, replace the placeholder `<AWS_ACCOUNT_ID>` in all deployment files:

```bash
# Replace placeholder with your actual AWS Account ID
find k8s/ -name "*.yaml" -exec sed -i "s/<AWS_ACCOUNT_ID>/${AWS_ACCOUNT_ID}/g" {} +
```

Also update the Karpenter EC2NodeClass (`k8s/karpenter-ec2nodeclass.yaml`):
- Replace `<KARPENTER_NODE_INSTANCE_PROFILE_NAME>` with your Karpenter node role name
- Replace `<EKS_CLUSTER_NAME>` with your cluster name

---

## Step 8: Apply Kubernetes Resources

> ⚠️ Apply in this exact order to satisfy dependencies.

```bash
# 1. Create namespace first
kubectl apply -f k8s/namespace.yaml

# 2. Apply Karpenter resources
kubectl apply -f k8s/karpenter-ec2nodeclass.yaml
kubectl apply -f k8s/karpenter-nodepool.yaml

# 3. Deploy microservices
kubectl apply -f k8s/user-service-deployment.yaml
kubectl apply -f k8s/user-service-service.yaml
kubectl apply -f k8s/user-service-hpa.yaml

kubectl apply -f k8s/product-service-deployment.yaml
kubectl apply -f k8s/product-service-service.yaml
kubectl apply -f k8s/product-service-hpa.yaml

kubectl apply -f k8s/order-service-deployment.yaml
kubectl apply -f k8s/order-service-service.yaml
kubectl apply -f k8s/order-service-hpa.yaml

# 4. Deploy dashboard
kubectl apply -f k8s/dashboard-deployment.yaml
kubectl apply -f k8s/dashboard-service.yaml

# 5. Apply ingress (creates ALB)
kubectl apply -f k8s/ingress.yaml

# Verify all pods are running
kubectl get pods -n eks-demo
kubectl get svc -n eks-demo
kubectl get hpa -n eks-demo
kubectl get ingress -n eks-demo
```

---

## Step 9: Access the Dashboard

```bash
# Get the ALB DNS name (may take 2-3 minutes to provision)
kubectl get ingress -n eks-demo -o jsonpath='{.items[0].status.loadBalancer.ingress[0].hostname}'
```

Open the ALB URL in your browser to access the **EKS Scaling Demo Dashboard**.

---

## Step 10: Test Autoscaling

### Watch pods in real-time
```bash
# Terminal 1: Watch pods
kubectl get pods -n eks-demo -w

# Terminal 2: Watch HPA
kubectl get hpa -n eks-demo -w

# Terminal 3: Watch nodes (to see Karpenter provision new nodes)
kubectl get nodes -w
```

### Trigger stress via Dashboard
1. Open the dashboard in your browser
2. Click **Start Stress** on one or more services
3. Watch the CPU percentage climb in the dashboard
4. In your terminal, observe:
   - HPA scales pods from 2 → up to 10 replicas
   - If the cluster runs out of capacity, Karpenter provisions new On-Demand nodes

### Trigger stress via CLI (alternative)
```bash
# Start stress on user-service
kubectl exec -n eks-demo deploy/user-service -- curl -X POST http://localhost:5001/stress/start

# Check stress status
kubectl exec -n eks-demo deploy/user-service -- curl http://localhost:5001/stress/status

# Stop stress
kubectl exec -n eks-demo deploy/user-service -- curl -X POST http://localhost:5001/stress/stop
```

### Verify HPA scaling
```bash
# Check current HPA status
kubectl get hpa -n eks-demo

# Expected output when under stress:
# NAME                  REFERENCE                    TARGETS    MINPODS   MAXPODS   REPLICAS   AGE
# user-service-hpa      Deployment/user-service      92%/70%    2         10        5          10m
# product-service-hpa   Deployment/product-service   8%/70%     2         10        2          10m
# order-service-hpa     Deployment/order-service     6%/70%     2         10        2          10m
```

---

## Cleanup

```bash
# Delete all resources
kubectl delete -f k8s/ingress.yaml
kubectl delete -f k8s/ --all
kubectl delete namespace eks-demo

# Uninstall Karpenter
helm uninstall karpenter -n kube-system

# Uninstall ALB Controller
helm uninstall aws-load-balancer-controller -n kube-system

# Delete ECR repositories
for SERVICE in user-service product-service order-service dashboard; do
  aws ecr delete-repository --repository-name $SERVICE --region $AWS_REGION --force
done

# Delete the EKS cluster
eksctl delete cluster --name $CLUSTER_NAME --region $AWS_REGION
```

---

## Folder Structure

```
eks-demo/
├── user-service/
│   ├── app.py                  # Flask app with stress endpoints
│   ├── requirements.txt        # Python dependencies
│   └── Dockerfile              # python:3.11-slim based image
├── product-service/
│   ├── app.py
│   ├── requirements.txt
│   └── Dockerfile
├── order-service/
│   ├── app.py
│   ├── requirements.txt
│   └── Dockerfile
├── dashboard/
│   ├── src/
│   │   ├── App.js              # React dashboard component
│   │   └── index.js            # React entry point
│   ├── public/
│   │   └── index.html          # HTML template
│   ├── package.json            # Node.js dependencies
│   ├── nginx.conf              # Nginx config for serving build
│   └── Dockerfile              # Multi-stage: node build → nginx serve
├── k8s/
│   ├── namespace.yaml          # eks-demo namespace
│   ├── user-service-deployment.yaml
│   ├── user-service-service.yaml
│   ├── user-service-hpa.yaml
│   ├── product-service-deployment.yaml
│   ├── product-service-service.yaml
│   ├── product-service-hpa.yaml
│   ├── order-service-deployment.yaml
│   ├── order-service-service.yaml
│   ├── order-service-hpa.yaml
│   ├── dashboard-deployment.yaml
│   ├── dashboard-service.yaml
│   ├── ingress.yaml            # ALB Ingress with path-based routing
│   ├── karpenter-nodepool.yaml # On-Demand, t3/t3a/m5, 20 CPU limit
│   └── karpenter-ec2nodeclass.yaml  # AL2023, placeholder selectors
└── README.md
```

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Pods stuck in `Pending` | Check `kubectl describe pod <pod>` — may need Karpenter to provision nodes |
| HPA shows `<unknown>` targets | Metrics Server may not be running. Verify with `kubectl top pods -n eks-demo` |
| ALB not creating | Check ALB controller logs: `kubectl logs -n kube-system deploy/aws-load-balancer-controller` |
| Karpenter not provisioning | Check Karpenter logs: `kubectl logs -n kube-system -l app.kubernetes.io/name=karpenter` |
| CORS errors in dashboard | Ensure Flask services have `flask-cors` installed and `CORS(app)` enabled |
| Dashboard can't reach services | Verify ingress rules and service DNS: `kubectl get svc -n eks-demo` |

---

## API Reference

All microservices expose the same endpoint pattern:

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check endpoint |
| `GET` | `/data` | Returns mock data for the service |
| `POST` | `/stress/start` | Start CPU stress test |
| `POST` | `/stress/stop` | Stop CPU stress test |
| `GET` | `/stress/status` | Get current stress status and CPU % |

---

## License

This project is for demonstration and educational purposes only.
