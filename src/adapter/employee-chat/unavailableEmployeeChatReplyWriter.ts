import { DomainError } from "../../domain/entity/domainError";
import type {
  EmployeeChatReply,
  EmployeeChatReplyInput,
  EmployeeChatReplyWriter,
} from "../../domain/usecase/adapter-interface/employeeChatReplyWriter";

export class UnavailableEmployeeChatReplyWriter
  implements EmployeeChatReplyWriter
{
  async respond(_input: EmployeeChatReplyInput): Promise<EmployeeChatReply> {
    throw new DomainError(
      "unavailable",
      "返事を書く AI はまだつながっていません",
    );
  }
}
