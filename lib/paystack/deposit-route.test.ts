import { beforeEach,describe,expect,it,vi } from "vitest";
const m=vi.hoisted(()=>({find:vi.fn(),transaction:vi.fn(),initiate:vi.fn(),updateMany:vi.fn(),count:vi.fn(),audit:vi.fn(),lock:vi.fn()}));
vi.mock("@/lib/authorization",()=>({getCurrentUser:async()=>({id:"00000000-0000-4000-8000-000000000001",email:"test@example.com"})}));
vi.mock("@/lib/marketplace/validation",()=>({isSameOrigin:()=>true}));
vi.mock("@/lib/paystack/client",()=>({requireTestKey:()=>"test"}));
vi.mock("@/lib/paystack/deposits",()=>({initiateRefund:m.initiate,verifyDeposit:vi.fn(),refundStatus:vi.fn(),initializeDeposit:vi.fn()}));
vi.mock("@/lib/paypal/client",()=>({PAYPAL_PROVIDER:"PAYPAL_SANDBOX",PAYPAL_CURRENCY:"USD",requireSandboxConfig:()=>({}),refundableUsdCents:(d:{chargeAmountCents:number;chargeFeeCents:number|null})=>d.chargeAmountCents-(d.chargeFeeCents??0),createDepositOrder:vi.fn(),captureDepositOrder:vi.fn(),refundCapture:vi.fn(),getRefund:vi.fn()}));
vi.mock("@/lib/paypal/rate",()=>({paypalDepositQuote:vi.fn()}));
vi.mock("@/lib/db",()=>({prisma:{securityDeposit:{findFirst:m.find},$transaction:m.transaction}}));
import { POST } from "../../app/api/deposits/route";
const id="00000000-0000-4000-8000-000000000002";
function request(){return new Request("http://localhost/api/deposits",{method:"POST",body:JSON.stringify({action:"withdraw",id})});}
describe("deposit withdrawal reservation",()=>{
 beforeEach(()=>{process.env.CARD_PAYMENTS_ENABLED="true";vi.resetAllMocks();m.find.mockResolvedValue({id,status:"VERIFIED",provider:"PAYSTACK_TEST",providerReference:"deposit-ref"});m.transaction.mockImplementation(async f=>f({$queryRaw:m.lock,booking:{count:m.count},securityDeposit:{updateMany:m.updateMany},auditLog:{create:m.audit}}));});
 it("does not initiate a refund when a booking is not cleared",async()=>{m.count.mockResolvedValue(1);expect((await POST(request())).status).toBe(409);expect(m.initiate).not.toHaveBeenCalled();});
 it("does not initiate twice if another request already reserved the deposit",async()=>{m.count.mockResolvedValue(0);m.updateMany.mockResolvedValue({count:0});expect((await POST(request())).status).toBe(409);expect(m.initiate).not.toHaveBeenCalled();});
 it("keeps the reservation when Paystack outcome is uncertain",async()=>{m.count.mockResolvedValue(0);m.updateMany.mockResolvedValue({count:1});m.initiate.mockRejectedValue(new Error("timeout"));expect((await POST(request())).status).toBe(502);expect(m.updateMany).toHaveBeenCalledTimes(1);expect(m.updateMany.mock.calls[0][0].data.status).toBe("REFUND_PENDING");});
});
