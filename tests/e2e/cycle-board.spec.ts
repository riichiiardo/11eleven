import { expect, test } from "@playwright/test";
import { mockBackend, id } from "./fixtures";

for(const width of [375,1440]) {
  test("Reservas y negociación sin desbordamiento a "+width, async ({page})=>{
    await page.setViewportSize({width,height:820});
    await mockBackend(page,{authenticated:true,draftStatus:"borrador"});
    await page.route("**/rpc/market_board*",async route=>{
      if(route.request().method()==="OPTIONS") return route.fallback();
      await route.fulfill({headers:{"access-control-allow-origin":"*"},json:{
        phase:"borrador",club:id(20),cycle:1,balance:10000,available:6000,
        bids:[{name:"Jugador de prueba",seller:"Club QA",reserved:true,id:id(303),count:2,best:4000,mine:false}],
        sales:[{id:id(41),player:id(303),name:"Jugador de prueba",seller:"Club QA",sellerId:id(20),buyer:"Club B",buyerId:id(21),cash:4000,status:"reservada"}]
      }});
    });
    await page.goto("/dashboard/mercado");
    await expect(page.getByRole("heading",{name:/Reservas activas/}).first()).toBeVisible();
    await expect(page.getByRole("link",{name:"Pujar"}).first()).toBeVisible();
    await page.goto("/dashboard/mercado/negociaciones");
    await expect(page.getByRole("button",{name:"Vendido",exact:true})).toBeVisible();
    page.once("dialog",dialog=>dialog.dismiss());
    await page.getByRole("button",{name:"Vendido",exact:true}).click();
    await page.getByRole("button",{name:"Enviadas",exact:true}).click();
    await expect(page.getByRole("button",{name:"Vendido",exact:true})).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
