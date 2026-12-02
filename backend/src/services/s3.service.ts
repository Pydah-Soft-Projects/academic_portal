import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../config/env.js";

let cachedClient: S3Client | null = null;

function getS3Client(): { client: S3Client; bucket: string } {
  const { region, accessKeyId, secretAccessKey, s3BucketName } = env.aws;
  if (!region || !accessKeyId || !secretAccessKey || !s3BucketName) {
    throw new Error(
      "AWS S3 is not configured. Please set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and S3_BUCKET_NAME.",
    );
  }

  if (!cachedClient) {
    cachedClient = new S3Client({
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }

  return { client: cachedClient, bucket: s3BucketName };
}

export async function uploadFileToS3(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<{ bucket: string; key: string; url: string }> {
  const { client, bucket } = getS3Client();

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType || "application/octet-stream",
    }),
  );

  const url = `https://${bucket}.s3.${env.aws.region}.amazonaws.com/${encodeURI(params.key)}`;
  return { bucket, key: params.key, url };
}

export async function getMaterialSignedUrl(params: {
  key: string;
  bucket?: string;
  fileName?: string;
  download?: boolean;
  expiresInSeconds?: number;
}): Promise<string> {
  const { client, bucket: defaultBucket } = getS3Client();
  const bucket = params.bucket || defaultBucket;

  const safeName = (params.fileName || "material").replace(/["\\]/g, "_");
  const disposition = params.download
    ? `attachment; filename="${safeName}"`
    : `inline; filename="${safeName}"`;

  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: params.key,
    ResponseContentDisposition: disposition,
  });

  return getSignedUrl(client, command, {
    expiresIn: params.expiresInSeconds ?? 3600,
  });
}

export async function deleteFileFromS3(params: {
  key: string;
  bucket?: string;
}): Promise<void> {
  const { client, bucket: defaultBucket } = getS3Client();
  const bucket = params.bucket || defaultBucket;

  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: params.key,
    }),
  );
}
