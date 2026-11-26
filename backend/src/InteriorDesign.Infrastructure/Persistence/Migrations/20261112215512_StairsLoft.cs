using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InteriorDesign.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class StairsLoft : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_rooms_space_type",
                table: "rooms");

            migrationBuilder.DropCheckConstraint(
                name: "ck_products_materials",
                table: "products");

            migrationBuilder.DropCheckConstraint(
                name: "ck_materials_type",
                table: "materials");

            migrationBuilder.DropCheckConstraint(
                name: "ck_designs_structural_confirmations",
                table: "designs");

            migrationBuilder.DropCheckConstraint(
                name: "ck_design_objects_material",
                table: "design_objects");

            migrationBuilder.CreateTable(
                name: "room_stairs",
                columns: table => new
                {
                    room_id = table.Column<string>(type: "character varying(64)", nullable: false),
                    id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    x_cm = table.Column<int>(type: "integer", nullable: false),
                    y_cm = table.Column<int>(type: "integer", nullable: false),
                    width_cm = table.Column<int>(type: "integer", nullable: false),
                    depth_cm = table.Column<int>(type: "integer", nullable: false),
                    ascends = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_room_stairs", x => new { x.room_id, x.id });
                    table.CheckConstraint("ck_room_stairs_ascends", "ascends IN ('norte', 'sur', 'este', 'oeste')");
                    table.CheckConstraint("ck_room_stairs_size", "x_cm >= 0 AND y_cm >= 0 AND width_cm > 0 AND depth_cm > 0");
                    table.ForeignKey(
                        name: "fk_room_stairs_rooms_room_id",
                        column: x => x.room_id,
                        principalTable: "rooms",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.AddCheckConstraint(
                name: "ck_rooms_space_type",
                table: "rooms",
                sql: "space_type IN ('sala', 'recamara', 'cocina', 'oficina', 'comedor', 'loft')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_products_materials",
                table: "products",
                sql: "cardinality(materials) > 0 AND materials <@ ARRAY['madera', 'marmol', 'concreto', 'ceramica', 'pintura', 'tela', 'metal', 'vidrio', 'ladrillo']::text[]");

            migrationBuilder.AddCheckConstraint(
                name: "ck_materials_type",
                table: "materials",
                sql: "type IN ('madera', 'marmol', 'concreto', 'ceramica', 'pintura', 'tela', 'metal', 'vidrio', 'ladrillo')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_designs_structural_confirmations",
                table: "designs",
                sql: "structural_confirmations <@ ARRAY['muro', 'columna', 'puerta', 'ventana', 'escalera']::text[]");

            migrationBuilder.AddCheckConstraint(
                name: "ck_design_objects_material",
                table: "design_objects",
                sql: "material IS NULL OR material IN ('madera', 'marmol', 'concreto', 'ceramica', 'pintura', 'tela', 'metal', 'vidrio', 'ladrillo')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "room_stairs");

            migrationBuilder.DropCheckConstraint(
                name: "ck_rooms_space_type",
                table: "rooms");

            migrationBuilder.DropCheckConstraint(
                name: "ck_products_materials",
                table: "products");

            migrationBuilder.DropCheckConstraint(
                name: "ck_materials_type",
                table: "materials");

            migrationBuilder.DropCheckConstraint(
                name: "ck_designs_structural_confirmations",
                table: "designs");

            migrationBuilder.DropCheckConstraint(
                name: "ck_design_objects_material",
                table: "design_objects");

            migrationBuilder.AddCheckConstraint(
                name: "ck_rooms_space_type",
                table: "rooms",
                sql: "space_type IN ('sala', 'recamara', 'cocina', 'oficina', 'comedor')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_products_materials",
                table: "products",
                sql: "cardinality(materials) > 0 AND materials <@ ARRAY['madera', 'marmol', 'concreto', 'ceramica', 'pintura', 'tela', 'metal', 'vidrio']::text[]");

            migrationBuilder.AddCheckConstraint(
                name: "ck_materials_type",
                table: "materials",
                sql: "type IN ('madera', 'marmol', 'concreto', 'ceramica', 'pintura', 'tela', 'metal', 'vidrio')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_designs_structural_confirmations",
                table: "designs",
                sql: "structural_confirmations <@ ARRAY['muro', 'columna', 'puerta', 'ventana']::text[]");

            migrationBuilder.AddCheckConstraint(
                name: "ck_design_objects_material",
                table: "design_objects",
                sql: "material IS NULL OR material IN ('madera', 'marmol', 'concreto', 'ceramica', 'pintura', 'tela', 'metal', 'vidrio')");
        }
    }
}
