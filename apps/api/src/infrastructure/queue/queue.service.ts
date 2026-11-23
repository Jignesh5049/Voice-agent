import { Injectable } from "@nestjs/common";
import { Queue } from "bullmq";
import { RedisService } from "../redis/redis.service";

@Injectable()
export class QueueService {
  constructor(private redisService: RedisService) {}

  addJob(queueName: string, jobName: string, data: unknown) {
    const queue = new Queue(queueName, {
      connection: this.redisService.getClient(),
    });
    return queue.add(jobName, data);
  }
}
